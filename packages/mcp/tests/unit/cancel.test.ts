import { once } from "node:events";
import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import {
  Client,
  InMemoryTransport,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import type { RedmineConfig } from "@redmine-ts/sdk";
import type { BearerGrant, BearerVerifier } from "../../src/index.ts";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { parseCli } from "../../src/config.ts";
import { createRedmineMcpHandler, createRedmineMcpServer } from "../../src/index.ts";
import { toNodeListener } from "../../src/node-http.ts";
import type { JsonObject } from "@redmine-ts/toolkit";
import { stdioServer } from "../../src/stdio.ts";
import { portOf } from "../../../toolkit/tests/input.ts";
import { sampleArgs } from "../../../toolkit/tests/sample-args.ts";

const KEY = "0d1e2a3d4b5e6e7f8a9b0c1d2e3f4a5b6c7d8e9f";

const servers: Array<Server> = [];
afterEach(async () => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    await new Promise((done) => {
      server.close(done);
    });
  }
});

async function listen(listener: (req: IncomingMessage, res: ServerResponse) => void) {
  const server = createServer(listener);
  servers.push(server);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return `http://127.0.0.1:${portOf(server)}`;
}

async function hangingRedmine() {
  const { promise: arrived, resolve: arrive } = Promise.withResolvers<void>();
  const { promise: aborted, resolve: abort } = Promise.withResolvers<void>();
  const url = await listen((request, response) => {
    response.setHeader("content-type", "application/json");
    if (request.url?.startsWith("/users/current.json")) {
      response.end(JSON.stringify({ user: { id: 1, login: "admin", admin: true } }));
    } else if (request.url?.startsWith("/issues.json")) {
      response.once("close", () => abort());
      arrive();
    } else {
      response.statusCode = 404;
      response.end("{}");
    }
  });
  return { url, arrived, aborted };
}

describe("a cancelled issues_list call", () => {
  it.each(["modern", "legacy"] as const)(
    "aborts its request to Redmine when the client disconnects over HTTP (%s)",
    async (era) => {
      const redmine = await hangingRedmine();
      const errors: Array<Error> = [];
      const handle = createRedmineMcpHandler({
        baseUrl: redmine.url,
        onError: (error) => errors.push(error),
      });
      const mcp = await listen(toNodeListener(handle, (error) => errors.push(error)));
      const client = new Client(
        { name: "cancel-test", version: "0.0.0" },
        era === "modern" ? { versionNegotiation: { mode: { pin: "2026-07-28" } } } : {},
      );
      const leave = new AbortController();
      await client.connect(
        new StreamableHTTPClientTransport(new URL(`${mcp}/mcp`), {
          requestInit: { headers: { "X-Redmine-API-Key": KEY } },
          fetch: (input, init) =>
            fetch(input, {
              ...init,
              signal: init?.signal ? AbortSignal.any([init.signal, leave.signal]) : leave.signal,
            }),
        }),
      );
      const call = client.callTool({ name: "issues_list", arguments: {} });
      call.catch(() => {});
      await redmine.arrived;
      leave.abort();
      await redmine.aborted;
      await expect(call).rejects.toThrow();
      expect(errors).toEqual([]);
    },
  );

  it("aborts its request to Redmine when the client sends notifications/cancelled over stdio", async () => {
    const redmine = await hangingRedmine();
    const command = parseCli([], { REDMINE_URL: redmine.url, REDMINE_API_KEY: KEY });
    if (command.kind !== "serve") {
      throw new Error(`expected serve, got ${command.kind}`);
    }
    const errors: Array<Error> = [];
    const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
    const sent: Array<string> = [];
    const send = clientEnd.send.bind(clientEnd);
    clientEnd.send = async (message, options) => {
      if ("method" in message) {
        sent.push(message.method);
      }
      return send(message, options);
    };
    const server = await stdioServer(command, (error) => errors.push(error))();
    server.onerror = (error) => errors.push(error);
    await server.connect(serverEnd);
    const client = new Client({ name: "cancel-test", version: "0.0.0" });
    await client.connect(clientEnd);
    const cancel = new AbortController();
    const call = client.callTool({ name: "issues_list", arguments: {} }, { signal: cancel.signal });
    call.catch(() => {});
    await redmine.arrived;
    cancel.abort("the user stopped it");
    await redmine.aborted;
    await expect(call).rejects.toThrow();
    expect(sent).toContain("notifications/cancelled");
    expect(errors).toEqual([]);
  });
});

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

async function connect(fetch: typeof globalThis.fetch) {
  const config: RedmineConfig = {
    baseUrl: "http://redmine.test",
    auth: { apiKey: "test-key" },
    fetch,
  };
  const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
  await createRedmineMcpServer(config).connect(serverEnd);
  const client = new Client({ name: "cancel-test", version: "0.0.0" });
  await client.connect(clientEnd);
  return client;
}

const LOOKUPS = new Map<string, JsonObject>([
  ["/trackers.json", { trackers: [] }],
  ["/enumerations/issue_priorities.json", { issue_priorities: [] }],
  ["/enumerations/time_entry_activities.json", { time_entry_activities: [] }],
  ["/users/current.json", { user: { id: 1, login: "admin", firstname: "A", lastname: "B" } }],
]);

const turn = () =>
  new Promise((resolve) => {
    setImmediate(resolve);
  });

/** The calls run in this process, so 100 turns of the event loop let all work in flight settle. */
async function settled(): Promise<void> {
  for (let count = 0; count < 100; count++) {
    await turn();
  }
}

async function heldStatuses() {
  const requests: Array<AbortSignal> = [];
  const waiting: Array<() => void> = [];
  const client = await connect(async (input, init) => {
    const { pathname } = new URL(new Request(input).url);
    if (pathname !== "/issue_statuses.json") {
      const answer = LOOKUPS.get(pathname);
      return answer === undefined ? json({}, 404) : json(answer);
    }
    const signal = init?.signal ?? new AbortController().signal;
    requests.push(signal);
    return new Promise<Response>((resolve, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      waiting.push(() =>
        resolve(json({ issue_statuses: [{ id: 1, name: "New", is_closed: false }] })),
      );
    });
  });
  const referenceData = (signal?: AbortSignal) =>
    client.callTool({ name: "reference_data", arguments: {} }, { signal });
  const until = async (count: number) => {
    while (requests.length < count) {
      await turn();
    }
  };
  const release = () => {
    for (const answer of waiting.splice(0)) {
      answer();
    }
  };
  return { referenceData, requests, until, release };
}

/** Whether `signal` aborts before the work in flight settles. */
async function aborted(signal: AbortSignal | undefined): Promise<boolean> {
  for (let count = 0; count < 100 && signal?.aborted === false; count++) {
    await turn();
  }
  return signal?.aborted === true;
}

describe("a cancelled call that waits for a shared lookup", () => {
  it("leaves the lookup to the other call that waits for it, and caches its result", async () => {
    const redmine = await heldStatuses();
    const first = new AbortController();
    const cancelled = redmine.referenceData(first.signal);
    const kept = redmine.referenceData();
    await redmine.until(1);
    first.abort(new Error("cancelled"));
    await expect(cancelled).rejects.toThrow("cancelled");
    expect(await aborted(redmine.requests[0])).toBe(false);
    redmine.release();
    expect((await kept).structuredContent).toMatchObject({
      statuses: [{ id: 1, name: "New" }],
    });
    await redmine.referenceData();
    expect(redmine.requests).toHaveLength(1);
  });

  it("aborts the lookup when no other call waits for it, and caches nothing", async () => {
    const redmine = await heldStatuses();
    const only = new AbortController();
    const cancelled = redmine.referenceData(only.signal);
    await redmine.until(1);
    only.abort(new Error("cancelled"));
    await expect(cancelled).rejects.toThrow("cancelled");
    expect(await aborted(redmine.requests[0])).toBe(true);
    const next = redmine.referenceData();
    await redmine.until(2);
    redmine.release();
    expect((await next).structuredContent).toMatchObject({ statuses: [{ id: 1, name: "New" }] });
  });
});

const RECORD = {
  id: 1,
  name: "x",
  login: "x",
  subject: "x",
  description: "x",
  notes: "x",
  is_closed: false,
  is_default: false,
  created_on: "2026-01-01T00:00:00Z",
  updated_on: "2026-01-01T00:00:00Z",
  title: "Wiki",
  text: "x",
  version: 1,
  status: { id: 1, name: "New" },
  project: { id: 1, name: "x" },
  tracker: { id: 1, name: "x" },
  author: { id: 1, name: "x" },
  priority: { id: 1, name: "x" },
  allowed_statuses: [{ id: 2, name: "Done" }],
  journals: [],
  attachments: [],
  relations: [],
  children: [],
  watchers: [],
  token: "1.x",
  filename: "x.txt",
  filesize: 1,
  content_type: "text/plain",
  content_url: "http://redmine.test/attachments/download/1/x.txt",
};

const ITEMS = [
  "attachment",
  "group",
  "issue",
  "issue_category",
  "membership",
  "project",
  "relation",
  "role",
  "time_entry",
  "upload",
  "user",
  "version",
  "wiki_page",
];

const LISTS = [
  "custom_fields",
  "document_categories",
  "files",
  "groups",
  "issue_categories",
  "issue_priorities",
  "issue_statuses",
  "issues",
  "memberships",
  "news",
  "projects",
  "queries",
  "relations",
  "results",
  "roles",
  "time_entries",
  "time_entry_activities",
  "trackers",
  "users",
  "versions",
  "wiki_pages",
];

const ANSWERS: ReadonlyArray<readonly [string, () => Response]> = [
  ["answers 404", () => json({ errors: ["Not found"] }, 404)],
  [
    "answers every record",
    () =>
      json({
        ...Object.fromEntries(ITEMS.map((key) => [key, RECORD])),
        ...Object.fromEntries(LISTS.map((key) => [key, [RECORD]])),
        total_count: 1,
        offset: 0,
        limit: 25,
      }),
  ],
];

const EXTRA_ARGS = new Map<string, JsonObject>([
  ["people_find", { issue_id: 1 }],
  ["text_read", { uri: "redmine://issues/1/description" }],
  [
    "text_edit",
    { uri: "redmine://issues/1/description", hash: "0", edits: [{ old: "a", new: "b" }] },
  ],
  ["attachments_upload", { files: [{ filename: "x", content_text: "x" }] }],
  ["files_create", { token: "1.0a" }],
  ["news_create", { uploads: [{ token: "1.0a" }] }],
  ["news_update", { uploads: [{ token: "1.0a" }] }],
  ["wiki_update", { uploads: [{ token: "1.0a" }] }],
]);

describe("a cancelled call of any listed tool", () => {
  it.each(ANSWERS)(
    "aborts every request it sent from the one the cancel meets on, when Redmine %s",
    async (_, answer) => {
      const listing = await connect(() => Promise.resolve(answer()));
      const { tools } = await listing.listTools();
      await listing.close();
      const live: Array<string> = [];
      const silent: Array<string> = [];
      for (const tool of tools) {
        for (let at = 0; ; at++) {
          const cancel = new AbortController();
          const signals: Array<AbortSignal | undefined> = [];
          const client = await connect(async (_input, init) => {
            const signal = init?.signal ?? undefined;
            signals.push(signal);
            if (signals.length <= at) {
              return answer();
            }
            cancel.abort(new Error("cancelled"));
            await aborted(signal);
            throw signal?.reason ?? new Error("not cancelled");
          });
          await client
            .callTool(
              {
                name: tool.name,
                arguments: { ...sampleArgs(tool.inputSchema), ...EXTRA_ARGS.get(tool.name) },
              },
              { signal: cancel.signal },
            )
            .catch(() => {});
          await settled();
          const reached = signals.length > at;
          live.push(
            ...(await Promise.all(signals.slice(at).map(aborted))).flatMap((cancelled, index) =>
              cancelled ? [] : [`${tool.name} #${at + index}`],
            ),
          );
          await client.close();
          if (!reached) {
            if (at === 0) {
              silent.push(tool.name);
            }
            break;
          }
        }
      }
      expect(silent).toEqual([]);
      expect(live).toEqual([]);
    },
  );
});

describe("a call cancelled before its tool runs", () => {
  it("sends no answer and counts no refused call", async () => {
    const observations: Array<string> = [];
    const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
    await createRedmineMcpServer(
      {
        baseUrl: "http://redmine.test",
        auth: { apiKey: "test-key" },
        access: "read-only",
        fetch: () => Promise.resolve(json({}, 404)),
      },
      { observe: (observation) => observations.push(observation.kind) },
    ).connect(serverEnd);
    const replies: Array<unknown> = [];
    clientEnd.onmessage = (message) => void replies.push(message);
    await clientEnd.start();
    await clientEnd.send({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "cancel-test", version: "0.0.0" },
      },
    });
    await clientEnd.send({ jsonrpc: "2.0", method: "notifications/initialized" });
    await clientEnd.send({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "raw_request", arguments: { method: "DELETE", path: "issues/1.json" } },
    });
    await clientEnd.send({
      jsonrpc: "2.0",
      method: "notifications/cancelled",
      params: { requestId: 2, reason: "the user stopped it" },
    });
    await settled();
    expect(replies).toHaveLength(1);
    expect(observations).toEqual([]);
  });
});

const PUBLIC_URL = "https://redmine.example.com/mcp";

function leftBeforeDispatch(credential: "bearer" | "key") {
  const requests: Array<string> = [];
  const leave = new AbortController();
  const grant: BearerGrant = {
    credential: { bearer: "redmine-token" },
    scopes: ["redmine:read"],
    resource: PUBLIC_URL,
    expiresAt: Math.floor(Date.now() / 1000) + 600,
    clientId: "client",
  };
  const verifier: BearerVerifier = {
    issuer: "https://auth.example.com",
    verify: async () => {
      leave.abort();
      return grant;
    },
  };
  const handle = createRedmineMcpHandler({
    baseUrl: "http://redmine.test",
    publicUrl: PUBLIC_URL,
    verifier,
    fetch: async (input, init) => {
      const request = new Request(input, init);
      requests.push(`${request.method} ${new URL(request.url).pathname}`);
      return json({ issues: [], total_count: 0, offset: 0, limit: 25 });
    },
  });
  if (credential === "key") {
    leave.abort();
  }
  const send = (headers: Record<string, string>, body: unknown) =>
    handle(
      new Request(PUBLIC_URL, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          ...(credential === "bearer"
            ? { authorization: "Bearer signed-in" }
            : { "X-Redmine-API-Key": KEY }),
          ...headers,
        },
        body: JSON.stringify(body),
        signal: leave.signal,
      }),
    );
  return { send, requests };
}

const ISSUES_LIST = { name: "issues_list", arguments: {} };

const CALLS: ReadonlyArray<
  readonly [string, Record<string, string>, { params: JsonObject } & JsonObject]
> = [
  ...["2025-11-25", "2025-06-18"].map(
    (version) =>
      [
        version,
        { "MCP-Protocol-Version": version },
        { jsonrpc: "2.0", id: 1, method: "tools/call", params: ISSUES_LIST },
      ] as const,
  ),
  ["no version header", {}, { jsonrpc: "2.0", id: 1, method: "tools/call", params: ISSUES_LIST }],
  [
    "2026-07-28",
    { "MCP-Protocol-Version": "2026-07-28", "Mcp-Method": "tools/call", "Mcp-Name": "issues_list" },
    {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        ...ISSUES_LIST,
        _meta: {
          "io.modelcontextprotocol/protocolVersion": "2026-07-28",
          "io.modelcontextprotocol/clientInfo": { name: "cancel-test", version: "0.0.0" },
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    },
  ],
];

describe("an HTTP call the client left before the handler dispatched it", () => {
  it.each(
    (["bearer", "key"] as const).flatMap((credential) =>
      CALLS.map((call) => [credential, ...call] as const),
    ),
  )("answers 499 and sends Redmine nothing (%s, %s)", async (credential, _, headers, body) => {
    const { send, requests } = leftBeforeDispatch(credential);
    const response = await send(headers, body);
    expect(requests).toEqual([]);
    expect(response.status).toBe(499);
    expect(await response.text()).toBe("");
  });
});
