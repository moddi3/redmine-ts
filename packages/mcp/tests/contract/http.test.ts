import { execFile, spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { afterAll, beforeAll, expect, it } from "vite-plus/test";
import { lastJson, texts } from "../connect.ts";
import { toolCount } from "../../../toolkit/tests/tool-counts.ts";
import { expectAdminToolsHidden } from "./servers.ts";
import { describeServers } from "../../../toolkit/tests/contract/env.ts";
import type { ContractServer } from "../../../toolkit/tests/contract/env.ts";
import { z } from "zod";

const Created = z.object({ id: z.number() });
const Uploaded = z.object({ uploads: z.array(z.looseObject({ token: z.string() })) });
const Linked = z.object({ links: z.array(z.object({ filename: z.string(), url: z.string() })) });
const UploadRef = z.strictObject({
  token: z.string(),
  filename: z.string(),
  content_type: z.string().optional(),
  description: z.string().optional(),
});

const cli = fileURLToPath(new URL("../../dist/cli.mjs", import.meta.url));

interface Running {
  child: ChildProcess;
  url: URL;
  stderr: () => string;
}

async function start(
  server: ContractServer,
  flags: Array<string> = [],
  env: Record<string, string> = {},
): Promise<Running> {
  if (!existsSync(cli)) {
    throw new Error(`${cli} is missing: run \`vp run build\` first`);
  }
  const port = flags.includes("--port") ? [] : ["--port", "0"];
  const child = spawn(process.execPath, [cli, "--http", ...port, ...flags], {
    env: {
      PATH: process.env.PATH,
      REDMINE_URL: server.baseUrl,
      REDMINE_VERSION: server.version,
      ...env,
    },
    stdio: ["ignore", "ignore", "pipe"],
  });
  let stderr = "";
  const url = await new Promise<URL>((resolve, reject) => {
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk;
      const printed = /serving MCP at (\S+)/.exec(stderr)?.[1];
      if (printed) {
        resolve(new URL(printed));
      }
    });
    child.once("exit", (code) => reject(new Error(`exited with ${code}: ${stderr}`)));
  });
  return { child, url, stderr: () => stderr };
}

async function freePort(): Promise<number> {
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const bound = probe.address();
  probe.close();
  await once(probe, "close");
  if (bound === null || typeof bound === "string") {
    throw new TypeError("The probe is not listening on a TCP port");
  }
  return bound.port;
}

/** A server under a base path, on localhost, so it hands out upload links. */
async function startWithLinks(
  server: ContractServer,
  env: Record<string, string> = {},
): Promise<Running & { publicUrl: string }> {
  const port = await freePort();
  const publicUrl = `http://localhost:${port}/team/mcp`;
  const running = await start(server, ["--port", String(port)], {
    REDMINE_MCP_PUBLIC_URL: publicUrl,
    ...env,
  });
  return { ...running, publicUrl };
}

async function linkFor(client: Client, file: Record<string, string>): Promise<string> {
  const made = await client.callTool({
    name: "attachments_upload_link",
    arguments: { files: [file] },
  });
  expect(made.isError, texts(made).join("\n")).toBeFalsy();
  return Linked.parse(made.structuredContent).links[0]!.url;
}

const curl = promisify(execFile);

async function connect(url: URL, key: string, era: "legacy" | "modern"): Promise<Client> {
  const client = new Client(
    { name: "redmine-mcp-contract", version: "0.0.0" },
    era === "modern" ? { versionNegotiation: { mode: { pin: "2026-07-28" } } } : {},
  );
  await client.connect(
    new StreamableHTTPClientTransport(url, {
      requestInit: { headers: { "X-Redmine-API-Key": key } },
    }),
  );
  return client;
}

describeServers("Streamable HTTP", (server) => {
  let full: Running;
  let readOnly: Running;
  const created: Array<number> = [];

  beforeAll(async () => {
    [full, readOnly] = await Promise.all([start(server), start(server, ["--read-only"])]);
  });

  afterAll(async () => {
    const client = await connect(full.url, server.adminKey, "modern");
    for (const issue_id of created) {
      await client.callTool({ name: "issues_delete", arguments: { issue_id } });
    }
    await Promise.all(
      [full, readOnly].map(({ child }) => {
        child.kill();
        return once(child, "exit");
      }),
    );
  });

  it.each(["legacy", "modern"] as const)(
    "lists the declared version's tools to a %s-era client",
    async (era) => {
      const client = await connect(full.url, server.adminKey, era);
      expect(client.getNegotiatedProtocolVersion()).toBe(
        era === "modern" ? "2026-07-28" : "2025-11-25",
      );
      const { tools } = await client.listTools();
      expect(tools).toHaveLength(toolCount("full", server.version));
      const upload = tools.find((tool) => tool.name === "attachments_upload");
      expect(upload?.inputSchema.properties).not.toHaveProperty("path");
    },
  );

  it.each(["legacy", "modern"] as const)(
    "lists a %s-era client whose key is not an admin's no tool that needs an admin key",
    async (era) => {
      const [asAdmin, asUser] = await Promise.all([
        connect(full.url, server.adminKey, era),
        connect(full.url, server.jsmithKey, era),
      ]);
      await expectAdminToolsHidden(server, asAdmin, asUser);
      const hidden = await asUser.callTool({ name: "users_list", arguments: {} });
      expect(texts(hidden)[0]).toContain(
        "Redmine answered 403 for users_list: it needs an admin key",
      );
    },
  );

  it("creates, reads and deletes an issue as the user whose key the request carries", async () => {
    const client = await connect(full.url, server.adminKey, "modern");
    const me = await client.callTool({ name: "users_current", arguments: {} });
    expect(me.structuredContent).toMatchObject({ login: "admin" });

    const subject = `MCP over HTTP ${Date.now().toString(36)}`;
    const issue = await client.callTool({
      name: "issues_create",
      arguments: { project_id: server.projectIdentifier, subject },
    });
    expect(issue.isError, texts(issue).join("\n")).toBeFalsy();
    const issue_id = Created.parse(issue.structuredContent).id;
    created.push(issue_id);
    const read = await client.callTool({ name: "issues_get", arguments: { issue_id } });
    expect(read.structuredContent).toMatchObject({ id: issue_id, subject });

    const deleted = await client.callTool({ name: "issues_delete", arguments: { issue_id } });
    expect(deleted.structuredContent).toEqual({ ok: true });
    created.pop();
  });

  it("passes Redmine's 401 for a wrong key on as a tool error", async () => {
    const client = await connect(full.url, "0000000000000000000000000000000000000000", "modern");
    const result = await client.callTool({ name: "users_current", arguments: {} });
    expect(result.isError).toBe(true);
    expect(lastJson(result)).toMatchObject({ kind: "unauthorized", status: 401 });
  });

  it("answers 401 with id null to a wrong key whose body is over 64 KiB", async () => {
    const unreadBodyServer = await start(server);
    try {
      const response = await fetch(unreadBodyServer.url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "X-Redmine-API-Key": "0000000000000000000000000000000000000000",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "users_current", arguments: {}, _meta: { pad: "x".repeat(4_000_000) } },
        }),
      });
      expect(response.status).toBe(401);
      expect(await response.json()).toMatchObject({
        id: null,
        error: { message: expect.stringContaining("does not accept the API key") },
      });
    } finally {
      unreadBodyServer.child.kill();
      await once(unreadBodyServer.child, "exit");
    }
  });

  it("attaches a 5 MiB file uploaded over HTTP with a user's key", async () => {
    const client = await connect(full.url, server.jsmithKey, "modern");
    const file = Buffer.alloc(5 * 1024 * 1024, "redmine");
    const upload = await client.callTool({
      name: "attachments_upload",
      arguments: { files: [{ filename: "large.bin", content_base64: file.toString("base64") }] },
    });
    expect(upload.isError, texts(upload).join("\n")).toBeFalsy();
    const issue = await client.callTool({
      name: "issues_create",
      arguments: {
        project_id: server.projectIdentifier,
        subject: `MCP 5 MiB upload ${Date.now().toString(36)}`,
        uploads: Uploaded.parse(upload.structuredContent).uploads,
      },
    });
    expect(issue.isError, texts(issue).join("\n")).toBeFalsy();
    const issue_id = Created.parse(issue.structuredContent).id;
    created.push(issue_id);
    const read = await client.callTool({
      name: "issues_get",
      arguments: { issue_id, include: ["attachments"] },
    });
    expect(read.structuredContent).toMatchObject({
      attachments: [{ filename: "large.bin", filesize: 5 * 1024 * 1024 }],
    });
  });

  it("answers 503 to a body over 64 KiB while Redmine is down, and still serves small requests", async () => {
    const running = await start({ ...server, baseUrl: "http://127.0.0.1:1" });
    try {
      const post = (body: string) =>
        fetch(running.url, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            accept: "application/json, text/event-stream",
            "X-Redmine-API-Key": server.adminKey,
          },
          body,
        });
      const large = await post(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/list",
          params: { pad: "x".repeat(100_000) },
        }),
      );
      expect(large.status).toBe(503);
      expect(await large.json()).toMatchObject({ id: null });
      const small = await post(
        JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }),
      );
      expect(small.status).toBe(200);
      await small.body?.cancel();
      expect(running.stderr()).not.toContain(server.adminKey);
    } finally {
      running.child.kill();
      await once(running.child, "exit");
    }
  });

  it("lists only reads with --read-only and refuses a forced write before sending", async () => {
    const client = await connect(readOnly.url, server.adminKey, "legacy");
    const { tools } = await client.listTools();
    expect(tools.filter((tool) => tool.annotations?.readOnlyHint !== true)).toEqual([]);
    const forced = await client.callTool({
      name: "issues_create",
      arguments: { project_id: server.projectIdentifier, subject: "forced over HTTP" },
    });
    expect(lastJson(forced)).toMatchObject({ kind: "access_denied", access: "read-only" });
  });

  it("answers 401 without the key header, 403 for a foreign Origin and 404 off /mcp", async () => {
    const post = (url: URL, headers: Record<string, string>) =>
      fetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          ...headers,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
      });
    expect((await post(full.url, {})).status).toBe(401);
    const key = { "X-Redmine-API-Key": server.adminKey };
    expect((await post(full.url, { ...key, Origin: "https://evil.example" })).status).toBe(403);
    expect((await post(new URL("/other", full.url), key)).status).toBe(404);
    expect(full.stderr()).not.toContain(server.adminKey);
  });

  it("answers a browser's preflight and sends CORS headers on the CLI's allowed origin", async () => {
    const allowed = "https://app.example.com";
    const running = await start(server, ["--allow-origin", allowed]);
    try {
      const preflight = await fetch(running.url, {
        method: "OPTIONS",
        headers: { Origin: allowed, "Access-Control-Request-Method": "POST" },
      });
      expect(preflight.status).toBe(204);
      expect(preflight.headers.get("access-control-allow-origin")).toBe(allowed);
      expect(preflight.headers.get("access-control-allow-headers")).toContain("X-Redmine-API-Key");
      const call = await fetch(running.url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          origin: allowed,
          "x-redmine-api-key": server.adminKey,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
      });
      expect(call.status).toBe(200);
      expect(call.headers.get("access-control-allow-origin")).toBe(allowed);
      await call.body?.cancel();
      const other = await fetch(running.url, {
        method: "OPTIONS",
        headers: { Origin: "http://app.example.com", "Access-Control-Request-Method": "POST" },
      });
      expect(other.status).toBe(403);
    } finally {
      running.child.kill();
      await once(running.child, "exit");
    }
  });

  it("uploads with curl through a link under a base path, as the caller, and attaches the token", async () => {
    const running = await startWithLinks(server);
    const dir = mkdtempSync(join(tmpdir(), "redmine-mcp-link-"));
    try {
      const client = await connect(new URL(running.publicUrl), server.jsmithKey, "modern");
      const url = await linkFor(client, {
        filename: "shot.png",
        content_type: "image/png",
        description: "Sent through a link",
      });
      expect(url.startsWith(`${running.publicUrl}/uploads/`)).toBe(true);
      const file = join(dir, "shot.png");
      writeFileSync(file, Buffer.alloc(2 * 1024 * 1024, "png"));
      const sent = await curl("curl", ["-sS", "--data-binary", `@${file}`, url]);
      const ref = UploadRef.parse(JSON.parse(sent.stdout));
      expect(ref).toMatchObject({
        filename: "shot.png",
        content_type: "image/png",
        description: "Sent through a link",
      });
      const again = await curl("curl", ["-sS", "-w", "%{http_code}", "--data-binary", "x", url]);
      expect(again.stdout).toMatch(/404$/);

      const issue = await client.callTool({
        name: "issues_create",
        arguments: {
          project_id: server.projectIdentifier,
          subject: `MCP upload link ${Date.now().toString(36)}`,
          uploads: [ref],
        },
      });
      expect(issue.isError, texts(issue).join("\n")).toBeFalsy();
      const issue_id = Created.parse(issue.structuredContent).id;
      created.push(issue_id);
      const read = await client.callTool({
        name: "issues_get",
        arguments: { issue_id, include: ["attachments"] },
      });
      const me = await client.callTool({ name: "users_current", arguments: {} });
      expect(read.structuredContent).toMatchObject({
        attachments: [
          {
            filename: "shot.png",
            filesize: 2 * 1024 * 1024,
            description: "Sent through a link",
            author: { id: Created.parse(me.structuredContent).id },
          },
        ],
      });
      expect(running.stderr()).not.toContain(url.slice(-43));
      expect(running.stderr()).not.toContain(server.jsmithKey);
    } finally {
      rmSync(dir, { recursive: true, force: true });
      running.child.kill();
      await once(running.child, "exit");
    }
  });

  it("answers 413 to a streamed body over the link's limit, and serves the next link", async () => {
    const running = await startWithLinks(server, { REDMINE_MCP_UPLOAD_LINK_MAX_BYTES: "65536" });
    try {
      const client = await connect(new URL(running.publicUrl), server.jsmithKey, "modern");
      const chunk = new Uint8Array(64 * 1024);
      let sent = 0;
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          if (sent === 16) {
            controller.close();
            return;
          }
          sent++;
          controller.enqueue(chunk);
        },
      });
      const over = await fetch(await linkFor(client, { filename: "big.bin" }), {
        method: "POST",
        body,
        duplex: "half",
      });
      expect(over.status).toBe(413);
      expect(await over.json()).toEqual({
        error: "The file is over this link's limit of 65536 bytes.",
      });
      const fits = await fetch(await linkFor(client, { filename: "small.bin" }), {
        method: "POST",
        body: new Uint8Array(1024),
      });
      expect(fits.status).toBe(201);
      expect(UploadRef.parse(await fits.json())).toMatchObject({ filename: "small.bin" });
    } finally {
      running.child.kill();
      await once(running.child, "exit");
    }
  });

  it("exits with 0 on SIGTERM", async () => {
    const running = await start(server);
    running.child.kill("SIGTERM");
    const [code] = await once(running.child, "exit");
    expect(code).toBe(0);
  });
});
