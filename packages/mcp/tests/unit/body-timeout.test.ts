import { once } from "node:events";
import { createServer } from "node:http";
import { connect as dial } from "node:net";
import type { Socket } from "node:net";
import { Server } from "@modelcontextprotocol/server";
import * as fc from "fast-check";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vite-plus/test";
import { createRedmineMcpHandler } from "../../src/index.ts";
import type { BearerVerifier, RedmineMcpHandlerOptions } from "../../src/index.ts";
import { toNodeListener } from "../../src/node-http.ts";
import { asInput, portOf } from "../../../toolkit/tests/input.ts";
import { settings } from "../../../sdk/tests/properties.ts";
import { watchBodyReads } from "./body-reads.ts";

const fakeClockDelay = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
const publicUrl = "http://localhost:3737/mcp";

async function whileClockRuns<T>(event: Promise<T>): Promise<T> {
  let done = false;
  void event.then(
    () => (done = true),
    () => (done = true),
  );
  while (!done) {
    await vi.advanceTimersByTimeAsync(10);
    await new Promise((resolve) => {
      setImmediate(resolve);
    });
  }
  return event;
}

const written = (socket: Socket, text: string) =>
  new Promise<void>((resolve, reject) => {
    socket.write(text, (error) => (error ? reject(error) : resolve()));
  });

const verifier: BearerVerifier = {
  issuer: "https://auth.example.com",
  verify: async (token) =>
    token === "alice"
      ? {
          credential: { bearer: "redmine-token-of-alice" },
          scopes: ["redmine:write"],
          resource: publicUrl,
          expiresAt: Math.floor(Date.now() / 1000) + 600,
          clientId: "client",
        }
      : undefined,
};

function handler(options: Partial<RedmineMcpHandlerOptions> = {}, slowMs = 0) {
  const errors: Array<Error> = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const key = request.headers.get("x-redmine-api-key");
    if (key !== "good-key" && request.headers.get("authorization") === null) {
      return new Response(null, { status: 401 });
    }
    if (new URL(request.url).pathname === "/users/current.json") {
      return Response.json({ user: { id: 1, login: "alice", admin: false } });
    }
    await fakeClockDelay(slowMs);
    return Response.json({ issue_statuses: [{ id: 1, name: "New", is_closed: false }] });
  };
  const handle = createRedmineMcpHandler({
    baseUrl: "http://redmine.test",
    fetch,
    onError: (error) => errors.push(error),
    ...options,
  });
  return { handle, errors };
}

const credentials = {
  key: { "x-redmine-api-key": "good-key" },
  bearer: { authorization: "Bearer alice" },
};

type Pause = () => Promise<void>;

const pause =
  (ms: number): Pause =>
  () =>
    fakeClockDelay(ms);

function post(
  headers: Record<string, string>,
  parts: Array<string | Pause>,
  { end = true } = {},
): Request {
  const encoder = new TextEncoder();
  return new Request(publicUrl, {
    method: "POST",
    headers: {
      host: "localhost:3737",
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-11-25",
      ...headers,
    },
    body: new ReadableStream({
      async start(controller) {
        for (const part of parts) {
          if (typeof part === "string") {
            controller.enqueue(encoder.encode(part));
          } else {
            await part();
          }
        }
        if (end) {
          controller.close();
        }
      },
    }),
    duplex: "half",
  });
}

const stalledUpload = `{"jsonrpc":"2.0","id":7,"method":"tools/call","params":{"name":"attachments_upload","arguments":{"files":[{"filename":"x.bin","content_base64":"${"A".repeat(100 * 1024)}`;

const toolCall = JSON.stringify({
  jsonrpc: "2.0",
  id: 7,
  method: "tools/call",
  params: { name: "issue_statuses_list", arguments: {} },
});

const toolsList = JSON.stringify({ jsonrpc: "2.0", id: 7, method: "tools/list", params: {} });

const late = "The request body took longer than 0.3 seconds to arrive.";

describe("a request body that does not arrive in time", () => {
  it.each(Object.entries(credentials))(
    "gets 408 with id null for a %s request that stops sending",
    async (_, headers) => {
      vi.useFakeTimers();
      try {
        const { handle, errors } = handler({ publicUrl, verifier, bodyTimeoutMs: 300 });
        let settled = false;
        const answer = handle(post(headers, [stalledUpload], { end: false }));
        void answer.then(() => (settled = true));
        await vi.advanceTimersByTimeAsync(299);
        expect(settled).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        expect(settled).toBe(true);
        const response = await answer;
        expect(response.status).toBe(408);
        expect(response.headers.get("connection")).toBeNull();
        expect(await response.json()).toEqual({
          jsonrpc: "2.0",
          id: null,
          error: { code: -32_000, message: late },
        });
        expect(errors.map((error) => error.message)).toEqual([late]);
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it("gets 408 for a body that keeps trickling past the limit", async () => {
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    const { handle } = handler({ bodyTimeoutMs: 300 });
    const trickle = [stalledUpload, ...Array.from({ length: 20 }, () => [pause(50), "A"]).flat()];
    let answer: Response | undefined;
    void handle(post(credentials.key, trickle, { end: false })).then((response) => {
      answer = response;
    });
    await vi.advanceTimersByTimeAsync(299);
    expect(answer).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(answer?.status).toBe(408);
  });

  it.each(Object.entries(credentials))(
    "gets 408 for a %s request that sends no body at all",
    async (_, headers) => {
      vi.useFakeTimers();
      onTestFinished(() => void vi.useRealTimers());
      const { handle } = handler({ publicUrl, verifier, bodyTimeoutMs: 300 });
      const answer = handle(post(headers, [], { end: false }));
      await vi.advanceTimersByTimeAsync(300);
      expect((await answer).status).toBe(408);
    },
  );

  it("still gets 401 for a key Redmine refuses", async () => {
    const { handle } = handler({ bodyTimeoutMs: 300 });
    const response = await handle(
      post({ "x-redmine-api-key": "bogus" }, [stalledUpload], { end: false }),
    );
    expect(response.status).toBe(401);
  });
});

describe("a request body that arrives in time", () => {
  it("is served though it pauses, once the key check passes", async () => {
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    const { handle } = handler({ bodyTimeoutMs: 10_000 });
    const answer = handle(
      post(credentials.key, [
        toolsList.slice(0, 30),
        pause(700),
        toolsList.slice(30, 50),
        pause(700),
        toolsList.slice(50),
      ]),
    );
    await vi.advanceTimersByTimeAsync(1400);
    const response = await answer;
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("attachments_upload");
  });

  it.each(Object.entries(credentials))(
    "gets a %s tool result that takes longer than the limit, since only the body is timed",
    async (_, headers) => {
      vi.useFakeTimers();
      try {
        const { handle, errors } = handler({ publicUrl, verifier, bodyTimeoutMs: 100 }, 400);
        const answer = handle(post(headers, [toolCall]));
        await vi.runAllTimersAsync();
        const response = await answer;
        expect(response.status).toBe(200);
        expect(await response.text()).toContain("New");
        expect(errors).toEqual([]);
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it.each([
    ["past the limit", { bodyTimeoutMs: 50 }],
    ["with a budget of 0", { maxBodyBytesInFlight: 0 }],
  ])("keeps a 2026-07-28 subscriptions/listen stream open %s", async (_, options) => {
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    const honoring = vi
      .spyOn(Server.prototype, "getCapabilities")
      .mockReturnValue({ tools: { listChanged: true } });
    try {
      const { handle } = handler(options);
      const listen = JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "subscriptions/listen",
        params: {
          notifications: { toolsListChanged: true },
          _meta: {
            "io.modelcontextprotocol/protocolVersion": "2026-07-28",
            "io.modelcontextprotocol/clientInfo": {
              name: "body-timeout-tests",
              version: "0.0.0",
            },
            "io.modelcontextprotocol/clientCapabilities": {},
          },
        },
      });
      const response = await handle(
        post(
          {
            ...credentials.key,
            "mcp-protocol-version": "2026-07-28",
            "mcp-method": "subscriptions/listen",
          },
          [listen],
        ),
      );
      expect(response.status).toBe(200);
      const reader = response.body!.getReader();
      expect(new TextDecoder().decode((await reader.read()).value)).toContain(
        "notifications/subscriptions/acknowledged",
      );
      let more = false;
      void reader.read().then(() => (more = true));
      await vi.advanceTimersByTimeAsync(300);
      expect(more).toBe(false);
      await reader.cancel();
    } finally {
      honoring.mockRestore();
    }
  });
});

it("takes a bodyTimeoutMs from 1 to 2 ** 31 - 1 milliseconds and throws on any other when created", async () => {
  const value = fc.oneof(
    fc.constantFrom(0, 0.5, 1, 2 ** 31 - 1, 2 ** 31, Number.NaN, null, "300"),
    fc.double(),
    fc.integer({ min: -(2 ** 32), max: 2 ** 32 }),
  );
  await fc.assert(
    fc.property(value, (bodyTimeoutMs) => {
      const create = () => handler({ bodyTimeoutMs: asInput<number>(bodyTimeoutMs) });
      if (typeof bodyTimeoutMs === "number" && bodyTimeoutMs >= 1 && bodyTimeoutMs <= 2 ** 31 - 1) {
        expect(create).not.toThrow();
      } else {
        expect(create).toThrow(/bodyTimeoutMs/);
      }
    }),
    settings({ runs: 200, because: "each run builds a handler" }),
  );
});

describe("over node:http", () => {
  let close: (() => Promise<void>) | undefined;
  afterEach(() => close?.());

  it("answers 408, then reads and drops the rest for 5 seconds and stops reading it", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    onTestFinished(() => void vi.useRealTimers());
    const { handle, bodies } = watchBodyReads(handler({ bodyTimeoutMs: 300 }).handle);
    const server = createServer(toNodeListener(handle, () => {}));
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    close = () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      });
    const socket = dial(portOf(server), "127.0.0.1");
    await once(socket, "connect");
    socket.on("error", () => undefined);
    const answered = once(socket, "data");
    socket.write(
      [
        "POST /mcp HTTP/1.1",
        "Host: localhost",
        "Content-Type: application/json",
        "Accept: application/json, text/event-stream",
        "MCP-Protocol-Version: 2025-11-25",
        "X-Redmine-API-Key: good-key",
        "Content-Length: 1000000",
        "",
        stalledUpload,
      ].join("\r\n"),
    );
    const [data] = await whileClockRuns(answered);
    const received = String(data);
    expect(received).toMatch(/^HTTP\/1\.1 408 /);
    expect(received.toLowerCase()).not.toContain("connection: close");
    const [body] = bodies;
    const piece = 64 * 1024;
    await written(socket, "A".repeat(piece));
    await body?.readTo(stalledUpload.length + piece);
    expect(body).toMatchObject({ read: stalledUpload.length + piece, cancelled: false });
    await vi.advanceTimersByTimeAsync(4999);
    expect(body?.cancelled).toBe(false);
    await written(socket, "A".repeat(piece));
    await body?.readTo(stalledUpload.length + 2 * piece);
    expect(body).toMatchObject({ read: stalledUpload.length + 2 * piece, cancelled: false });
    await vi.advanceTimersByTimeAsync(1);
    expect(body?.cancelled).toBe(true);
  });
});
