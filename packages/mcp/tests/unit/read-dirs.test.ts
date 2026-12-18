import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { pathToFileURL } from "node:url";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vite-plus/test";
import { parseCli } from "../../src/config.ts";
import { stdioServer } from "../../src/stdio.ts";
import { portOf } from "../../../toolkit/tests/input.ts";
import { lastJson, texts } from "../connect.ts";

const KEY = "0d1e2a3d4b5e6e7f8a9b0c1d2e3f4a5b6c7d8e9f";

const uploaded: Array<string> = [];
const redmine = createServer((request, response) => {
  response.setHeader("content-type", "application/json");
  if (request.url?.startsWith("/users/current.json")) {
    response.end(JSON.stringify({ user: { id: 1, login: "admin", api_key: KEY, admin: true } }));
    return;
  }
  if (request.method === "POST" && request.url?.startsWith("/uploads.json")) {
    const chunks: Array<Buffer> = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      uploaded.push(Buffer.concat(chunks).toString());
      response.statusCode = 201;
      response.end(
        JSON.stringify({ upload: { id: uploaded.length, token: `${uploaded.length}.abc` } }),
      );
    });
    return;
  }
  response.statusCode = 404;
  response.end("{}");
});
let env: Parameters<typeof parseCli>[1];

beforeAll(async () => {
  await new Promise<void>((done) => {
    redmine.listen(0, "127.0.0.1", done);
  });
  env = { REDMINE_URL: `http://127.0.0.1:${portOf(redmine)}`, REDMINE_API_KEY: KEY };
});
afterAll(() => redmine.close());

let base: string;
let filesDir: string;
let project: string;
let other: string;

beforeEach(() => {
  uploaded.length = 0;
  base = realpathSync(mkdtempSync(join(tmpdir(), "redmine-mcp-read-dirs-")));
  filesDir = join(base, "files");
  project = join(base, "project");
  other = join(base, "other");
  for (const dir of [filesDir, join(project, "tmp"), other]) {
    mkdirSync(dir, { recursive: true });
  }
  writeFileSync(join(project, "tmp", "shot.png"), "shot");
  writeFileSync(join(other, "notes.txt"), "notes");
  writeFileSync(join(base, "secret.txt"), "secret");
  symlinkSync(join(base, "secret.txt"), join(project, "link.txt"));
});

afterEach(() => {
  rmSync(base, { recursive: true, force: true });
});

type Era = "legacy" | "modern";

async function connect(
  settings: Record<string, string>,
  {
    era = "legacy",
    roots,
  }: { era?: Era; roots?: () => ReadonlyArray<string> | Promise<ReadonlyArray<string>> } = {},
) {
  const command = parseCli([], { ...env, REDMINE_MCP_FILES_DIR: filesDir, ...settings });
  if (command.kind !== "serve") {
    throw new Error(command.kind === "error" ? command.message : command.kind);
  }
  const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
  serveStdio(
    stdioServer(command, (error) => {
      throw error;
    }),
    { transport: serverEnd },
  );
  const client = new Client(
    { name: "read-dirs-test", version: "0.0.0" },
    {
      ...(roots === undefined ? {} : { capabilities: { roots: { listChanged: true } } }),
      ...(era === "modern" ? { versionNegotiation: { mode: { pin: "2026-07-28" } } } : {}),
    },
  );
  if (roots !== undefined) {
    client.setRequestHandler("roots/list", async () => ({
      roots: (await roots()).map((uri) => ({ uri })),
    }));
  }
  await client.connect(clientEnd);
  return client;
}

const fileUri = (dir: string) => pathToFileURL(dir).href;

const upload = (client: Client, path: string) =>
  client.callTool({ name: "attachments_upload", arguments: { files: [{ path }] } });

describe("REDMINE_MCP_READ_DIRS", () => {
  it("lets attachments_upload read an absolute path in a named directory", async () => {
    const client = await connect({ REDMINE_MCP_READ_DIRS: [project, other].join(delimiter) });
    const result = await upload(client, join(other, "notes.txt"));
    expect(result.isError, texts(result).join("\n")).toBeFalsy();
    expect(result.structuredContent).toEqual({
      uploads: [{ token: "1.abc", filename: "notes.txt" }],
    });
    expect(uploaded).toEqual(["notes"]);
  });

  it.each([
    ["a relative path that leaves the files directory into it", "../project/tmp/shot.png"],
    ["an absolute path that leaves it with ..", "PROJECT/../secret.txt"],
    ["a symlink in it to a file outside", "PROJECT/link.txt"],
  ])("refuses %s before sending", async (_, given) => {
    const client = await connect({ REDMINE_MCP_READ_DIRS: project });
    const result = await upload(client, given.replace("PROJECT", project));
    expect(result.isError).toBe(true);
    expect(texts(result)[0]).toContain("resolves outside the files directory");
    expect(uploaded).toEqual([]);
  });

  it("reads through a read directory that is a symlink, and refuses a symlink in it to a file outside", async () => {
    const linked = join(base, "linked");
    symlinkSync(project, linked);
    const client = await connect({ REDMINE_MCP_READ_DIRS: linked });
    const through = await upload(client, join(linked, "tmp", "shot.png"));
    expect(through.isError, texts(through).join("\n")).toBeFalsy();
    const direct = await upload(client, join(project, "tmp", "shot.png"));
    expect(direct.isError, texts(direct).join("\n")).toBeFalsy();
    const escaped = await upload(client, join(linked, "link.txt"));
    expect(texts(escaped)[0]).toContain("resolves outside the files directory");
    expect(uploaded).toEqual(["shot", "shot"]);
  });

  it("names the read directories when it refuses an absolute path", async () => {
    const client = await connect({ REDMINE_MCP_READ_DIRS: project });
    const result = await upload(client, join(other, "notes.txt"));
    expect(texts(result)[0]).toContain(
      `resolves outside the files directory "${filesDir}" or the read directories "${project}"`,
    );
  });

  it("describes the extra directories in the path argument", async () => {
    const client = await connect({ REDMINE_MCP_READ_DIRS: project });
    const tool = (await client.listTools()).tools.find(({ name }) => name === "attachments_upload");
    expect(tool?.inputSchema).toHaveProperty(
      "properties.files.items.properties.path.description",
      expect.stringContaining("a directory the server may read from"),
    );
  });

  it("still saves attachments only to the files directory", async () => {
    const client = await connect({ REDMINE_MCP_READ_DIRS: project });
    const result = await client.callTool({
      name: "attachments_save",
      arguments: { attachment_id: 1 },
    });
    expect(lastJson(result)).toMatchObject({ kind: "not_found" });
  });
});

describe.each(["legacy", "modern"] as const)("REDMINE_MCP_READ_ROOTS on a %s client", (era) => {
  it("reads an absolute path in a root the client lists", async () => {
    const client = await connect(
      { REDMINE_MCP_READ_ROOTS: "true" },
      { era, roots: () => [fileUri(project)] },
    );
    const result = await upload(client, join(project, "tmp", "shot.png"));
    expect(result.isError, texts(result).join("\n")).toBeFalsy();
    expect(uploaded).toEqual(["shot"]);
  });

  it("reads no root without the setting", async () => {
    const client = await connect({}, { era, roots: () => [fileUri(project)] });
    const result = await upload(client, join(project, "tmp", "shot.png"));
    expect(texts(result)[0]).toContain(`resolves outside the files directory "${filesDir}"`);
    expect(uploaded).toEqual([]);
  });

  it("reads no root of a client that offers none", async () => {
    const client = await connect({ REDMINE_MCP_READ_ROOTS: "true" }, { era });
    const result = await upload(client, join(project, "tmp", "shot.png"));
    expect(texts(result)[0]).toContain("resolves outside the files directory");
  });
});

describe("REDMINE_MCP_READ_ROOTS", () => {
  it("follows roots/list_changed on a legacy client", async () => {
    let roots = [fileUri(project)];
    const client = await connect({ REDMINE_MCP_READ_ROOTS: "true" }, { roots: () => roots });
    expect((await upload(client, join(other, "notes.txt"))).isError).toBe(true);
    roots = [fileUri(other)];
    await client.sendRootsListChanged();
    const moved = await upload(client, join(other, "notes.txt"));
    expect(moved.isError, texts(moved).join("\n")).toBeFalsy();
    expect((await upload(client, join(project, "tmp", "shot.png"))).isError).toBe(true);
  });

  it("asks a modern client for roots only for an absolute path", async () => {
    let asked = 0;
    const client = await connect(
      { REDMINE_MCP_READ_ROOTS: "true" },
      {
        era: "modern",
        roots: () => {
          asked++;
          return [fileUri(project)];
        },
      },
    );
    writeFileSync(join(filesDir, "a.txt"), "a");
    expect((await upload(client, "a.txt")).isError).toBeFalsy();
    expect(asked).toBe(0);
    expect((await upload(client, join(project, "tmp", "shot.png"))).isError).toBeFalsy();
    expect(asked).toBe(1);
    expect((await upload(client, join(project, "tmp", "shot.png"))).isError).toBeFalsy();
    expect(asked).toBe(2);
  });

  it("keeps roots a modern client answered to the call that asked for them", async () => {
    const client = await connect(
      { REDMINE_MCP_READ_ROOTS: "true" },
      { era: "modern", roots: () => [fileUri(project)] },
    );
    const path = join(project, "tmp", "shot.png");
    expect((await upload(client, path)).isError).toBeFalsy();
    const declined = { inputResponses: { other: { action: "decline" } } };
    const retry = await client.callTool(
      Object.assign({ name: "attachments_upload", arguments: { files: [{ path }] } }, declined),
    );
    expect(retry.isError, texts(retry).join("\n")).toBe(true);
  });

  it("does not ask a modern client for roots for an absolute path in the files directory or a read directory", async () => {
    let asked = 0;
    const client = await connect(
      { REDMINE_MCP_READ_ROOTS: "true", REDMINE_MCP_READ_DIRS: other },
      {
        era: "modern",
        roots: () => {
          asked++;
          return [fileUri(project)];
        },
      },
    );
    writeFileSync(join(filesDir, "a.txt"), "a");
    expect((await upload(client, join(filesDir, "a.txt"))).isError).toBeFalsy();
    expect((await upload(client, join(other, "notes.txt"))).isError).toBeFalsy();
    expect(asked).toBe(0);
  });

  it("reads an absolute path in the files directory or a read directory while a legacy client never answers roots/list", async () => {
    const client = await connect(
      { REDMINE_MCP_READ_ROOTS: "true", REDMINE_MCP_READ_DIRS: other },
      { roots: () => new Promise(() => {}) },
    );
    writeFileSync(join(filesDir, "a.txt"), "a");
    expect((await upload(client, join(filesDir, "a.txt"))).isError).toBeFalsy();
    expect((await upload(client, join(other, "notes.txt"))).isError).toBeFalsy();
    expect(uploaded).toEqual(["a", "notes"]);
  }, 2000);
});

// The SDK refuses a root that is not a file: URL in a roots/list result, so only the 2026-07-28 answer can carry one.
describe.each([
  ["legacy", "a file: root on another host", "file://evil.host"],
  ["modern", "a file: root on another host", "file://evil.host"],
  ["modern", "an https: root", "https://example.com"],
] as const)("MCP roots on a %s client", (era, kind, prefix) => {
  it(`names no directory with ${kind}`, async () => {
    const client = await connect(
      { REDMINE_MCP_READ_ROOTS: "true" },
      { era, roots: () => [`${prefix}${project}`] },
    );
    const result = await upload(client, join(project, "tmp", "shot.png"));
    expect(texts(result)[0]).toContain("resolves outside the files directory");
    expect(uploaded).toEqual([]);
  });
});

describe.each(["legacy", "modern"] as const)("MCP roots on a %s client", (era) => {
  it("reads a file: root on localhost", async () => {
    const client = await connect(
      { REDMINE_MCP_READ_ROOTS: "true" },
      { era, roots: () => [`file://localhost${project}`] },
    );
    const result = await upload(client, join(project, "tmp", "shot.png"));
    expect(result.isError, texts(result).join("\n")).toBeFalsy();
    expect(uploaded).toEqual(["shot"]);
  });
});

describe("the read settings", () => {
  it.each([
    [{ REDMINE_MCP_READ_DIRS: "/tmp" }, "REDMINE_MCP_READ_DIRS needs REDMINE_MCP_FILES_DIR"],
    [{ REDMINE_MCP_READ_ROOTS: "true" }, "REDMINE_MCP_READ_ROOTS needs REDMINE_MCP_FILES_DIR"],
    [{ REDMINE_MCP_READ_ROOTS: "yes", REDMINE_MCP_FILES_DIR: "/tmp" }, "must be true or false"],
    [
      { REDMINE_MCP_READ_DIRS: "/no/such/dir", REDMINE_MCP_FILES_DIR: "/tmp" },
      "must be existing directories",
    ],
  ])("refuse %j", (settings, message) => {
    const command = parseCli([], { ...env, ...settings });
    expect(command).toMatchObject({ kind: "error", message: expect.stringContaining(message) });
  });

  it("are ignored over HTTP, with a warning", () => {
    const command = parseCli(["--http"], {
      REDMINE_URL: env.REDMINE_URL,
      REDMINE_MCP_READ_DIRS: "/tmp",
      REDMINE_MCP_READ_ROOTS: "true",
    });
    expect(command).toMatchObject({
      kind: "http",
      warnings: [
        expect.stringContaining("REDMINE_MCP_READ_DIRS is ignored over HTTP"),
        expect.stringContaining("REDMINE_MCP_READ_ROOTS is ignored over HTTP"),
      ],
    });
  });
});
