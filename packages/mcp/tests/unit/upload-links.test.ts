import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createRedmineMcpHandler, memoryUploadLinkStore } from "../../src/index.ts";
import type { BearerVerifier, RedmineMcpHandlerOptions, UploadLinkStore } from "../../src/index.ts";
import { texts } from "../connect.ts";
import { callOk } from "./harness.ts";

const PUBLIC_URL = "https://mcp.example.com/team/mcp";
const UPLOADS = "https://mcp.example.com/team/mcp/uploads/";
const REDMINE_TOKEN = "7.ed32257a2ab0f7526c0d72c32994c58b";

type Handler = (request: Request) => Promise<Response>;

interface Links {
  links: Array<{ filename: string; url: string }>;
  expires_at: string;
  max_bytes: number;
}

function fakeRedmine() {
  const uploads: Array<{ key: string | null; search: string; bytes: number }> = [];
  let failUploads = false;
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const key = request.headers.get("x-redmine-api-key") ?? request.headers.get("authorization");
    const url = new URL(request.url);
    if (key !== "alice-key" && key !== "bob-key" && key !== "Bearer redmine-token-of-carol") {
      return new Response(null, { status: 401 });
    }
    if (url.pathname === "/users/current.json") {
      return Response.json({ user: { id: 1, login: key, admin: false } });
    }
    if (url.pathname === "/uploads.json") {
      const bytes = (await request.arrayBuffer()).byteLength;
      if (failUploads) {
        return new Response("down", { status: 500 });
      }
      uploads.push({ key, search: url.search, bytes });
      return Response.json({ upload: { id: 7, token: REDMINE_TOKEN } }, { status: 201 });
    }
    return Response.json({}, { status: 404 });
  };
  return {
    fetch,
    uploads,
    failUploads: () => {
      failUploads = true;
    },
  };
}

function setup(options: Partial<RedmineMcpHandlerOptions> = {}) {
  const redmine = fakeRedmine();
  const errors: Array<Error> = [];
  const handle = createRedmineMcpHandler({
    baseUrl: "http://redmine.test",
    fetch: redmine.fetch,
    publicUrl: PUBLIC_URL,
    retry: false,
    onError: (error) => errors.push(error),
    ...options,
  });
  const send = (
    url: string,
    body: NonNullable<RequestInit["body"]>,
    headers: Record<string, string> = {},
  ) =>
    handle(
      new Request(url, {
        method: "POST",
        headers,
        body,
        ...(body instanceof ReadableStream ? { duplex: "half" } : {}),
      }),
    );
  return { handle, redmine, errors, send };
}

async function connect(
  handle: Handler,
  key = "alice-key",
  url = PUBLIC_URL,
  header = "X-Redmine-API-Key",
): Promise<Client> {
  const client = new Client(
    { name: "redmine-mcp-tests", version: "0.0.0" },
    { versionNegotiation: { mode: { pin: "2026-07-28" } } },
  );
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const headers = new Headers(request.headers);
    headers.set(header, key);
    const body = request.body && (await request.arrayBuffer());
    return handle(new Request(request, { method: request.method, headers, body }));
  };
  await client.connect(new StreamableHTTPClientTransport(new URL(url), { fetch }));
  return client;
}

async function links(
  handle: Handler,
  files: Array<object> = [{ filename: "shot.png" }],
  client?: Client,
) {
  const { structuredContent } = await callOk<Links>(
    client ?? (await connect(handle)),
    "attachments_upload_link",
    { files },
  );
  return structuredContent;
}

/** A store that hands back a record even after its time to live, as a store may. */
function keepingStore(): UploadLinkStore {
  const records = new Map<string, string>();
  return {
    put: async (key, record) => void records.set(key, record),
    take: async (key) => {
      const record = records.get(key);
      records.delete(key);
      return record;
    },
  };
}

async function listed(handle: Handler, url = PUBLIC_URL): Promise<Array<string>> {
  const client = await connect(handle, "alice-key", url);
  return (await client.listTools()).tools.map((tool) => tool.name);
}

function chunks(...sizes: Array<number>): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const size of sizes) {
        controller.enqueue(new Uint8Array(size));
      }
      controller.close();
    },
  });
}

afterEach(() => {
  vi.useRealTimers();
});

describe("attachments_upload_link", () => {
  it.each([
    [5 * 1024 * 1024, "takes at most 5.0 MB,"],
    [5_000_000, "takes at most 4.7 MB,"],
    [1500, "takes at most 1 KB,"],
    [1000, "takes at most 1000 bytes,"],
  ])("describes a limit of %i bytes without overstating it", async (maxBytes, text) => {
    const { handle } = setup({ uploadLinks: { maxBytes } });
    const client = await connect(handle);
    const { tools } = await client.listTools();
    const tool = tools.find((entry) => entry.name === "attachments_upload_link");
    expect(tool?.description).toContain(text);
  });

  it("hands out links under the publicUrl's path that upload as the caller once", async () => {
    const { handle, redmine, send } = setup();
    const before = Date.now();
    const made = await links(handle, [
      { filename: "shot.png", content_type: "image/png", description: "The error" },
    ]);
    expect(made.max_bytes).toBe(5 * 1024 * 1024);
    const expiresAt = Date.parse(made.expires_at);
    expect(expiresAt).toBeGreaterThanOrEqual(Math.floor(before / 1000) * 1000 + 299_000);
    expect(expiresAt).toBeLessThanOrEqual(before + 301_000);
    const [link] = made.links;
    expect(link?.filename).toBe("shot.png");
    expect(link?.url).toMatch(new RegExp(`^${UPLOADS}[\\w-]{43}$`));

    const uploaded = await send(link!.url, new Uint8Array(1234));
    expect(uploaded.status).toBe(201);
    expect(await uploaded.json()).toEqual({
      token: REDMINE_TOKEN,
      filename: "shot.png",
      content_type: "image/png",
      description: "The error",
    });
    expect(redmine.uploads).toEqual([
      { key: "alice-key", search: "?filename=shot.png&content_type=image%2Fpng", bytes: 1234 },
    ]);

    const again = await send(link!.url, new Uint8Array(1));
    expect(again.status).toBe(404);
    expect(redmine.uploads).toHaveLength(1);
  });

  it("gives each file its own link", async () => {
    const { handle } = setup();
    const made = await links(handle, [{ filename: "a.log" }, { filename: "b.log" }]);
    expect(made.links.map((link) => link.filename)).toEqual(["a.log", "b.log"]);
    expect(new Set(made.links.map((link) => link.url)).size).toBe(2);
  });

  it("refuses a link after it expires", async () => {
    const { handle, redmine, send } = setup({ uploadLinks: { ttlSeconds: 60 } });
    const [link] = (await links(handle)).links;
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 61_000 });
    const response = await send(link!.url, "late");
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      error: "This upload link is unknown, used or expired. Ask for a new one.",
    });
    expect(redmine.uploads).toEqual([]);
  });

  it("refuses an expired link from a store that still holds it", async () => {
    const { handle, redmine, send } = setup({
      uploadLinks: { ttlSeconds: 60, store: keepingStore() },
    });
    const [link] = (await links(handle)).links;
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 61_000 });
    expect((await send(link!.url, "late")).status).toBe(404);
    expect(redmine.uploads).toEqual([]);
  });

  it("refuses an unknown or malformed token without reaching Redmine", async () => {
    const { redmine, send } = setup();
    for (const token of ["A".repeat(43), "short", "../../oauth/token"]) {
      expect((await send(UPLOADS + token, "x")).status).toBe(404);
    }
    expect(redmine.uploads).toEqual([]);
  });

  it("answers 405 to anything but POST and keeps the link", async () => {
    const { handle, send } = setup();
    const [link] = (await links(handle)).links;
    const got = await handle(new Request(link!.url));
    expect(got.status).toBe(405);
    expect(got.headers.get("allow")).toBe("POST");
    expect((await send(link!.url, "x")).status).toBe(201);
  });

  it("cuts a body off at the limit while it streams, before Redmine gets all of it", async () => {
    const { handle, redmine, send } = setup({ uploadLinks: { maxBytes: 10 } });
    const [link] = (await links(handle)).links;
    const response = await send(link!.url, chunks(6, 6, 6));
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({
      error: "The file is over this link's limit of 10 bytes.",
    });
    expect(redmine.uploads).toEqual([]);
  });

  it("refuses a declared Content-Length over the limit before reading the body", async () => {
    const { handle, redmine, send } = setup({ uploadLinks: { maxBytes: 10 } });
    const [link] = (await links(handle)).links;
    let read = false;
    const body = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          read = true;
          controller.enqueue(new Uint8Array(11));
          controller.close();
        },
      },
      { highWaterMark: 0 },
    );
    const response = await send(link!.url, body, { "content-length": "11" });
    expect(response.status).toBe(413);
    expect(read).toBe(false);
    expect(redmine.uploads).toEqual([]);
  });

  it("takes a body of exactly the limit", async () => {
    const { handle, redmine, send } = setup({ uploadLinks: { maxBytes: 10 } });
    const [link] = (await links(handle)).links;
    expect((await send(link!.url, chunks(4, 6))).status).toBe(201);
    expect(redmine.uploads.map((upload) => upload.bytes)).toEqual([10]);
  });

  it.each([
    [{ "X-Redmine-API-Key": "bob-key" }],
    [{ Authorization: "Bearer someone-elses-token" }],
  ])("refuses an upload that carries another credential, %j", async (headers) => {
    const { handle, redmine, send } = setup();
    const [link] = (await links(handle)).links;
    const response = await send(link!.url, "x", headers);
    expect(response.status).toBe(403);
    expect(redmine.uploads).toEqual([]);
  });

  it("takes an upload that carries the credential that asked for the link", async () => {
    const { handle, redmine, send } = setup();
    const [link] = (await links(handle)).links;
    const response = await send(link!.url, "x", { "X-Redmine-API-Key": "alice-key" });
    expect(response.status).toBe(201);
    expect(redmine.uploads.map((upload) => upload.key)).toEqual(["alice-key"]);
  });

  it("makes a link with an OAuth bearer token that uploads with that token", async () => {
    const verifier: BearerVerifier = {
      issuer: "https://auth.example.com",
      verify: async (token) =>
        token === "carol-token"
          ? {
              credential: { bearer: "redmine-token-of-carol" },
              scopes: ["redmine:write"],
              resource: PUBLIC_URL,
              expiresAt: Math.floor(Date.now() / 1000) + 600,
              clientId: "client",
            }
          : undefined,
    };
    const { handle, redmine, send } = setup({ verifier });
    const client = await connect(handle, "Bearer carol-token", PUBLIC_URL, "Authorization");
    const [link] = (await links(handle, undefined, client)).links;
    const response = await send(link!.url, "x", { Authorization: "Bearer carol-token" });
    expect(response.status).toBe(201);
    expect(redmine.uploads.map((upload) => upload.key)).toEqual(["Bearer redmine-token-of-carol"]);
  });

  it("caps the links one credential has waiting, and frees one as it is used or expires", async () => {
    const { handle, send } = setup();
    const alice = await connect(handle);
    const twenty = Array.from({ length: 20 }, (_, at) => ({ filename: `${at}.log` }));
    const made = [];
    for (let call = 0; call < 5; call++) {
      made.push(...(await links(handle, twenty, alice)).links);
    }
    const refused = await alice.callTool({
      name: "attachments_upload_link",
      arguments: { files: [{ filename: "one-more.log" }] },
    });
    expect(refused.isError).toBe(true);
    expect(texts(refused).join("\n")).toContain(
      "this credential has 100 upload links waiting and may have 100, so 1 more do not fit",
    );
    expect((await links(handle, undefined, await connect(handle, "bob-key"))).links).toHaveLength(
      1,
    );

    expect((await send(made[0]!.url, "x")).status).toBe(201);
    expect((await links(handle, undefined, alice)).links).toHaveLength(1);
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 301_000 });
    expect((await links(handle, twenty, alice)).links).toHaveLength(20);
  });

  it("counts the links of every bearer token for one Redmine credential together", async () => {
    const verifier: BearerVerifier = {
      issuer: "https://auth.example.com",
      verify: async (token) =>
        token === "carol-token" || token === "carol-refreshed-token"
          ? {
              credential: { bearer: "redmine-token-of-carol" },
              scopes: ["redmine:write"],
              resource: PUBLIC_URL,
              expiresAt: Math.floor(Date.now() / 1000) + 600,
              clientId: "client",
            }
          : undefined,
    };
    const { handle } = setup({ verifier });
    const first = await connect(handle, "Bearer carol-token", PUBLIC_URL, "Authorization");
    const refreshed = await connect(
      handle,
      "Bearer carol-refreshed-token",
      PUBLIC_URL,
      "Authorization",
    );
    const twenty = Array.from({ length: 20 }, (_, at) => ({ filename: `${at}.log` }));
    for (const client of [first, refreshed, first, refreshed, first]) {
      expect((await links(handle, twenty, client)).links).toHaveLength(20);
    }
    const refused = await refreshed.callTool({
      name: "attachments_upload_link",
      arguments: { files: [{ filename: "one-more.log" }] },
    });
    expect(texts(refused).join("\n")).toContain("this credential has 100 upload links waiting");
  });

  it("makes no link of a call whose files do not all fit under the cap", async () => {
    const { handle } = setup();
    const alice = await connect(handle);
    const files = (count: number) =>
      Array.from({ length: count }, (_, at) => ({ filename: `${at}.log` }));
    for (const count of [20, 20, 20, 20, 10]) {
      await links(handle, files(count), alice);
    }
    const refused = await alice.callTool({
      name: "attachments_upload_link",
      arguments: { files: files(20) },
    });
    expect(texts(refused).join("\n")).toContain(
      "this credential has 90 upload links waiting and may have 100, so 20 more do not fit",
    );
    expect((await links(handle, files(10), alice)).links).toHaveLength(10);
  });

  it("frees the places of a call whose links the store refuses", async () => {
    const inner = memoryUploadLinkStore();
    let down = true;
    const store: UploadLinkStore = {
      put: async (key, record, ttlSeconds) => {
        if (down) {
          throw new Error("storage is down");
        }
        await inner.put(key, record, ttlSeconds);
      },
      take: (key) => inner.take(key),
    };
    const { handle } = setup({ uploadLinks: { store } });
    const alice = await connect(handle);
    const twenty = Array.from({ length: 20 }, (_, at) => ({ filename: `${at}.log` }));
    const refused = await alice.callTool({
      name: "attachments_upload_link",
      arguments: { files: twenty },
    });
    expect(refused.isError).toBe(true);
    down = false;
    for (let call = 0; call < 5; call++) {
      expect((await links(handle, twenty, alice)).links).toHaveLength(20);
    }
  });

  it("hands no link to an API key Redmine refuses", async () => {
    const puts: Array<string> = [];
    const store = memoryUploadLinkStore();
    const { handle } = setup({
      uploadLinks: { store: { ...store, put: async (key) => void puts.push(key) } },
    });
    const client = await connect(handle, "wrong-key");
    const result = await client.callTool({
      name: "attachments_upload_link",
      arguments: { files: [{ filename: "a.txt" }] },
    });
    expect(result.isError).toBe(true);
    expect(puts).toEqual([]);
  });

  it("keeps neither the link nor the credential in the store", async () => {
    const records = new Map<string, string>();
    const inner = memoryUploadLinkStore();
    const store: UploadLinkStore = {
      put: async (key, record, ttlSeconds) => {
        records.set(key, record);
        await inner.put(key, record, ttlSeconds);
      },
      take: (key) => inner.take(key),
    };
    const { handle, send } = setup({ uploadLinks: { store } });
    const [link] = (await links(handle)).links;
    const token = link!.url.slice(UPLOADS.length);
    const [key, record] = [...records][0]!;
    expect(key).not.toContain(token);
    expect(record).not.toContain(token);
    expect(record).not.toContain("alice-key");
    expect(atob(record.replaceAll("-", "+").replaceAll("_", "/"))).not.toContain("alice-key");
    expect((await send(link!.url, "x")).status).toBe(201);
  });

  it("logs a failed upload without the link or the credential", async () => {
    const { handle, redmine, errors, send } = setup();
    const [link] = (await links(handle)).links;
    redmine.failUploads();
    const response = await send(link!.url, "x");
    expect(response.status).toBe(502);
    const token = link!.url.slice(UPLOADS.length);
    const logged = errors.map((error) => `${error.message} ${error.stack} ${String(error.cause)}`);
    expect(logged.length).toBeGreaterThan(0);
    expect(logged.join("\n")).not.toContain(token);
    expect(logged.join("\n")).not.toContain("alice-key");
  });

  it("answers 503 when the store fails, without logging the link", async () => {
    const store: UploadLinkStore = {
      put: async () => undefined,
      take: async () => {
        throw new Error("storage is down");
      },
    };
    const { handle, errors, send } = setup({ uploadLinks: { store } });
    const [link] = (await links(handle)).links;
    expect((await send(link!.url, "x")).status).toBe(503);
    expect(errors.map((error) => error.message).join("\n")).not.toContain(
      link!.url.slice(UPLOADS.length),
    );
  });

  it("reports a store that refuses a link as a tool error", async () => {
    const store: UploadLinkStore = {
      put: async () => {
        throw new Error("10000 upload links are waiting to be used");
      },
      take: async () => undefined,
    };
    const { handle } = setup({ uploadLinks: { store } });
    const client = await connect(handle);
    const result = await client.callTool({
      name: "attachments_upload_link",
      arguments: { files: [{ filename: "a.txt" }] },
    });
    expect(result.isError).toBe(true);
    expect(texts(result).join("\n")).toContain("No upload link was made");
  });
});

describe("memoryUploadLinkStore", () => {
  it("drops a record once its time to live ends", async () => {
    const store = memoryUploadLinkStore();
    await store.put("key", "record", 60);
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 61_000 });
    expect(await store.take("key")).toBeUndefined();
  });

  it("holds at most 10,000 waiting records, and makes room as they expire", async () => {
    const store = memoryUploadLinkStore();
    for (let at = 0; at < 10_000; at++) {
      await store.put(`key-${at}`, "record", 60);
    }
    await expect(store.put("one-more", "record", 60)).rejects.toThrow(
      "10000 upload links are waiting to be used",
    );
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 61_000 });
    await store.put("one-more", "record", 60);
    expect(await store.take("one-more")).toBe("record");
  });
});

describe("where attachments_upload_link is listed", () => {
  it.each([
    ["an https publicUrl", { publicUrl: PUBLIC_URL }, true],
    ["http on localhost", { publicUrl: "http://localhost:3737/mcp" }, true],
    ["http elsewhere", { publicUrl: "http://mcp.example.com/mcp" }, false],
    ["no publicUrl", { publicUrl: undefined }, false],
    ["read-only", { publicUrl: PUBLIC_URL, access: "read-only" as const }, false],
    ["no-delete", { publicUrl: PUBLIC_URL, access: "no-delete" as const }, true],
  ])("with %s: %s", async (_, options, expected) => {
    const { handle } = setup(options);
    expect((await listed(handle, options.publicUrl)).includes("attachments_upload_link")).toBe(
      expected,
    );
  });

  it("names the link tool in attachments_upload only where it is listed", async () => {
    const description = async (options: Partial<RedmineMcpHandlerOptions>) => {
      const client = await connect(setup(options).handle);
      const { tools } = await client.listTools();
      return tools.find((tool) => tool.name === "attachments_upload")?.description ?? "";
    };
    expect(await description({})).toContain("attachments_upload_link");
    expect(await description({ publicUrl: undefined })).not.toContain("attachments_upload_link");
  });

  it("refuses uploadLinks settings without a publicUrl that can carry links", () => {
    expect(() =>
      setup({ publicUrl: "http://mcp.example.com/mcp", uploadLinks: { maxBytes: 10 } }),
    ).toThrow("uploadLinks needs a publicUrl that is https, or http on localhost");
  });

  it.each([
    [{ maxBytes: 0 }, "uploadLinks.maxBytes must be a whole number of bytes"],
    [{ maxBytes: 1.5 }, "uploadLinks.maxBytes must be a whole number of bytes"],
    [{ ttlSeconds: 0 }, "uploadLinks.ttlSeconds must be a whole number from 1 to 3600"],
    [{ ttlSeconds: 3601 }, "uploadLinks.ttlSeconds must be a whole number from 1 to 3600"],
  ])("refuses uploadLinks %j", (uploadLinks, message) => {
    expect(() => setup({ uploadLinks })).toThrow(message);
  });

  it("lets tools select attachments_upload_link alone", async () => {
    const { handle } = setup({ tools: ["attachments_upload_link"] });
    expect(await listed(handle)).toEqual(["attachments_upload_link"]);
  });
});
