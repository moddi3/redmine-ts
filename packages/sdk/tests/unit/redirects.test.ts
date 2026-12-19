import { createServer } from "node:http";
import type { IncomingHttpHeaders, Server } from "node:http";
import { afterEach, describe, expect, test } from "vite-plus/test";
import { resolveConfig } from "../../src/core/config.ts";
import type { Auth, RedmineConfig, SdkEvent } from "../../src/core/config.ts";
import { createEngine } from "../../src/core/engine.ts";
import type { Download } from "../../src/core/files.ts";
import { portOf } from "../input.ts";
import { failure } from "./fixtures/fake-fetch.ts";
import { ops } from "./fixtures/registry.ts";

const KEY = "SYNTHETIC-KEY-0123456789abcdef0123";
const issue = { id: 1, subject: "Printer on fire" };

interface Answer {
  status: number;
  headers?: Record<string, string>;
  body?: string;
}

interface Seen {
  method: string;
  path: string;
  headers: IncomingHttpHeaders;
}

const json = (body: unknown): Answer => ({
  status: 200,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});
const to = (location: string, status = 302): Answer => ({ status, headers: { location } });

const servers: Array<Server> = [];
afterEach(() => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    server.close();
  }
});

/** A server on every local address, so `127.0.0.1` and `localhost` reach it as two hosts. */
async function listen(route: (path: string) => Answer) {
  const seen: Array<Seen> = [];
  const server = createServer((request, response) => {
    request.resume();
    request.on("end", () => {
      const path = request.url ?? "";
      seen.push({ method: request.method ?? "", path, headers: request.headers });
      const { status, headers, body } = route(path);
      response.writeHead(status, headers).end(body);
    });
  });
  await new Promise<void>((resolve) => {
    server.listen(0, resolve);
  });
  servers.push(server);
  const port = portOf(server);
  return { port, origin: `http://127.0.0.1:${port}`, otherHost: `http://localhost:${port}`, seen };
}

interface TlsSeen {
  url: string;
  headers: Headers;
  credentials: RequestCredentials | undefined;
}

/**
 * Node has no https server without a certificate, so https URLs are answered here in process, and every other
 * URL goes to the real fetch.
 */
function stubTls(route: (url: URL) => Answer) {
  const seen: Array<TlsSeen> = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.protocol !== "https:") {
      return fetch(input, init);
    }
    seen.push({
      url: url.href,
      headers: new Headers(init?.headers),
      credentials: init?.credentials,
    });
    const { status, headers, body } = route(url);
    return new Response(body ?? null, { status, headers });
  };
  return { fetch: fetchImpl, seen };
}

const engineAt = (baseUrl: string, config: Partial<RedmineConfig> = {}) =>
  createEngine(resolveConfig({ baseUrl, auth: { apiKey: KEY }, retry: false, ...config }), {
    currentUser: ops.getCurrentUser,
  });

const calls = [
  ["GET", ops.getIssue, { issue_id: 1 }],
  ["POST", ops.createIssue, { subject: "s" }],
  ["PUT", ops.updateIssue, { issue_id: 1, notes: "n" }],
  ["DELETE", ops.deleteIssue, { issue_id: 1 }],
] as const;

describe.each([301, 302, 303, 307, 308])("a %i within baseUrl", (status) => {
  test.each(calls)(
    "a %s follows it only when it is a GET, with the key",
    async (method, op, input) => {
      const server = await listen((path) =>
        path === "/redmine/target.json" ? json({ issue }) : to("/redmine/target.json", status),
      );
      const call = engineAt(`${server.origin}/redmine`).call(op, input);

      if (method === "GET") {
        expect(await call).toEqual(issue);
        expect(server.seen.map((s) => [s.method, s.path, s.headers["x-redmine-api-key"]])).toEqual([
          ["GET", "/redmine/issues/1.json", KEY],
          ["GET", "/redmine/target.json", KEY],
        ]);
        return;
      }
      const error = await failure(call);
      expect(error.data).toEqual({
        kind: "moved",
        status,
        location: `${server.origin}/redmine/target.json`,
        hint: `The client follows no redirect for a ${method}.`,
      });
      expect(error.message).toBe(
        `Redmine answered ${status} on ${op.id}, a redirect to ${server.origin}/redmine/target.json. Nothing was sent there. The client follows no redirect for a ${method}.`,
      );
      expect(server.seen.map((s) => `${s.method} ${s.path}`)).toEqual([
        `${method} ${method === "POST" ? "/redmine/issues.json" : "/redmine/issues/1.json"}`,
      ]);
    },
  );
});

describe("a redirect outside baseUrl", () => {
  test.each(calls)(
    "a %s to another port is moved, names the baseUrl, and sends nothing there",
    async (_method, op, input) => {
      const target = await listen(() => json({ issue }));
      const server = await listen((path) => to(`${target.origin}${path}`, 307));
      const error = await failure(engineAt(`${server.origin}/redmine`).call(op, input));

      expect(error.data).toMatchObject({ kind: "moved", status: 307 });
      expect(error.data.kind === "moved" && error.data.base_url).toBe(`${target.origin}/redmine/`);
      expect(error.message).toContain(
        `If that is the server's address, set baseUrl to ${target.origin}/redmine/.`,
      );
      expect(server.seen).toHaveLength(1);
      expect(target.seen).toEqual([]);
    },
  );

  test.each([
    ["an API key", { apiKey: KEY }],
    ["basic auth", { basic: { login: "u", password: "p" } }],
  ] as const)(
    "a GET to another host with %s is moved and sends nothing there",
    async (_name, auth) => {
      const server = await listen((path) =>
        path.startsWith("/redmine/")
          ? to(`http://localhost:${server.port}/elsewhere${path}`)
          : json({ issue }),
      );
      const error = await failure(
        engineAt(`${server.origin}/redmine`, { auth }).call(ops.getIssue, { issue_id: 1 }),
      );

      expect(error.data).toEqual({
        kind: "moved",
        status: 302,
        location: `http://localhost:${server.port}/elsewhere/redmine/issues/1.json`,
        hint: "The client follows a redirect only within baseUrl.",
        base_url: `http://localhost:${server.port}/elsewhere/redmine/`,
      });
      expect(server.seen.map((s) => [s.headers.host, s.path])).toEqual([
        [`127.0.0.1:${server.port}`, "/redmine/issues/1.json"],
      ]);
    },
  );

  test.each([
    ["the same origin outside the base", "/issues/1.json", "/"],
    ["a sibling of the base path", "/redmine2/issues/1.json", "/redmine2/"],
    ["a path that only starts like the base", "/redmine.old/issues/1.json", "/redmine.old/"],
  ])("a GET to %s is moved and sends nothing there", async (_name, location, address) => {
    const server = await listen((path) =>
      path === "/redmine/issues/1.json" ? to(location, 301) : json({ issue }),
    );
    const error = await failure(
      engineAt(`${server.origin}/redmine`).call(ops.getIssue, { issue_id: 1 }),
    );

    expect(error.data).toEqual({
      kind: "moved",
      status: 301,
      location: `${server.origin}${location}`,
      hint: "The client follows a redirect only within baseUrl.",
      base_url: `${server.origin}${address}`,
    });
    expect(server.seen).toHaveLength(1);
  });

  test("a GET on a server at the root follows a redirect anywhere on its origin", async () => {
    const server = await listen((path) =>
      path === "/issues/1.json" ? to("/canonical/issues/1.json") : json({ issue }),
    );

    expect(await engineAt(server.origin).call(ops.getIssue, { issue_id: 1 })).toEqual(issue);
    expect(server.seen.map((s) => s.path)).toEqual(["/issues/1.json", "/canonical/issues/1.json"]);
  });

  test("a GET with no hint of the server's address says only why it stopped", async () => {
    const server = await listen(() => to("http://localhost:1/login"));
    const error = await failure(
      engineAt(`${server.origin}/redmine`).call(ops.getIssue, { issue_id: 1 }),
    );

    expect(error.data).toMatchObject({
      location: "http://localhost:1/login",
      hint: "The client follows a redirect only within baseUrl.",
    });
  });

  test.each([
    [
      "the same path",
      (port: number) => `https://127.0.0.1:${port}/redmine/issues/1.json`,
      "redmine/",
    ],
    ["another path", () => "https://127.0.0.1/", "redmine/"],
  ])(
    "a GET from http to https on the same host with %s is moved and suggests the https baseUrl",
    async (_name, location, path) => {
      const live = await listen(() => to(location(live.port), 301));
      const target = location(live.port);
      const tls = stubTls(() => json({ issue }));
      const error = await failure(
        engineAt(`${live.origin}/redmine`, { fetch: tls.fetch }).call(ops.getIssue, {
          issue_id: 1,
        }),
      );
      const host = new URL(target).host;

      expect(error.data).toEqual({
        kind: "moved",
        status: 301,
        location: target,
        hint: "The client does not follow http to https, and this request already sent its credentials over http in clear text.",
        base_url: `https://${host}/${path}`,
      });
      expect(error.message).toContain(
        `in clear text. If that is the server's address, set baseUrl to https://${host}/${path}.`,
      );
      expect(tls.seen).toEqual([]);
    },
  );

  test("a GET from https to http is moved, suggests no http baseUrl, and sends nothing there", async () => {
    const seen: Array<string> = [];
    const error = await failure(
      engineAt("https://tracker.test/redmine", {
        fetch: async (input) => {
          seen.push(String(input));
          return new Response(null, {
            status: 301,
            headers: { location: "http://tracker.test/redmine/issues/1.json" },
          });
        },
      }).call(ops.getIssue, { issue_id: 1 }),
    );

    expect(error.data).toEqual({
      kind: "moved",
      status: 301,
      location: "http://tracker.test/redmine/issues/1.json",
      hint: "The client follows a redirect only within baseUrl.",
    });
    expect(seen).toEqual(["https://tracker.test/redmine/issues/1.json"]);
  });

  test.each([
    ["a user name and password within baseUrl", "http://u:p@127.0.0.1:PORT/redmine/x.json"],
    ["a user name within baseUrl", "http://u@127.0.0.1:PORT/redmine/x.json"],
  ])("a GET to an address with %s is moved and sends nothing there", async (_name, location) => {
    const server = await listen((path) =>
      path === "/redmine/issues/1.json"
        ? to(location.replace("PORT", String(server.port)))
        : json({ issue }),
    );
    const error = await failure(
      engineAt(`${server.origin}/redmine`).call(ops.getIssue, { issue_id: 1 }),
    );

    expect(error.data).toMatchObject({
      kind: "moved",
      status: 302,
      hint: "The client follows no redirect to an address with a user name or password.",
    });
    expect(server.seen).toHaveLength(1);
  });

  test.each(["/redmine/..%2fevil", "/redmine/..%2Fevil", "/redmine/a%5cb", "/redmine/a%5C..%5Cb"])(
    "a GET to %s within baseUrl is moved, because a proxy may decode it outside the base",
    async (location) => {
      const server = await listen((path) =>
        path === "/redmine/issues/1.json" ? to(location) : json({ issue }),
      );
      const error = await failure(
        engineAt(`${server.origin}/redmine`).call(ops.getIssue, { issue_id: 1 }),
      );

      expect(error.data).toEqual({
        kind: "moved",
        status: 302,
        location: `${server.origin}${location}`,
        hint: "The client follows no redirect whose path holds an encoded slash or backslash, which a proxy may route outside baseUrl.",
      });
      expect(server.seen).toHaveLength(1);
    },
  );

  test("a stream upload redirected with 307 is moved, and nothing reaches the target", async () => {
    const target = await listen(() => json({ upload: { token: "t" } }));
    const server = await listen((path) => to(`${target.origin}${path}`, 307));
    const file = new ReadableStream<Uint8Array>({
      start: (controller) => {
        controller.enqueue(new TextEncoder().encode("bytes"));
        controller.close();
      },
    });
    const error = await failure(
      engineAt(`${server.origin}/redmine`).call(ops.uploadAttachmentFile, { file }),
    );

    expect(error.data).toMatchObject({ kind: "moved", status: 307 });
    expect(target.seen).toEqual([]);
  });
});

describe("the hop limit", () => {
  const chain = (hops: number) => (path: string) => {
    const n = path === "/redmine/issues/1.json" ? 0 : Number(path.slice("/redmine/hop".length));
    return n < hops ? to(`/redmine/hop${n + 1}`) : json({ issue });
  };

  test("a GET follows 5 redirects within baseUrl", async () => {
    const server = await listen(chain(5));
    const events: Array<SdkEvent> = [];
    const engine = engineAt(`${server.origin}/redmine`, { onEvent: (event) => events.push(event) });

    expect(await engine.call(ops.getIssue, { issue_id: 1 })).toEqual(issue);
    expect(server.seen).toHaveLength(6);
    expect(events.flatMap((e) => (e.type === "request" ? [[e.attempt, e.url]] : []))).toEqual([
      [1, `${server.origin}/redmine/issues/1.json`],
      ...[1, 2, 3, 4, 5].map((n) => [1, `${server.origin}/redmine/hop${n}`]),
    ]);
  });

  test.each([
    ["a sixth redirect", chain(6)],
    [
      "a redirect loop",
      (path: string) => to(path === "/redmine/loop" ? "/redmine/issues/1.json" : "/redmine/loop"),
    ],
  ])("%s is moved after 5 hops and sent nowhere", async (_name, route) => {
    const server = await listen(route);
    const error = await failure(
      engineAt(`${server.origin}/redmine`).call(ops.getIssue, { issue_id: 1 }),
    );

    expect(error.data).toMatchObject({
      kind: "moved",
      status: 302,
      hint: "The client follows at most 5 redirects.",
    });
    expect(server.seen).toHaveLength(6);
  });
});

describe("attachment downloads", () => {
  const downloads = [
    ["a download", ops.downloadAttachmentFile, { attachment_id: 7, filename: "a.txt" }],
    ["a thumbnail", ops.downloadThumbnail, { attachment_id: 7 }],
  ] as const;

  test.each(downloads)(
    "%s follows a redirect to https storage with no credentials",
    async (_name, op, input) => {
      for (const auth of [
        { apiKey: KEY },
        { basic: { login: "u", password: "p" } },
      ] satisfies Array<Auth>) {
        const server = await listen(() => to("https://storage.test/signed?sig=1"));
        const tls = stubTls((url) =>
          url.host === "storage.test"
            ? to("https://cdn.test/signed?sig=2", 307)
            : { status: 200, headers: { "content-type": "image/png" }, body: "file bytes" },
        );
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the engine returns unknown here; these ops return a Download
        const download = (await engineAt(`${server.origin}/redmine`, {
          auth,
          fetch: tls.fetch,
        }).call(op, input)) as Download;

        expect(new TextDecoder().decode(await download.bytes())).toBe("file bytes");
        expect(server.seen[0]?.headers).toMatchObject(
          "apiKey" in auth ? { "x-redmine-api-key": KEY } : { authorization: "Basic dTpw" },
        );
        expect(
          tls.seen.map((s) => ({
            url: s.url,
            credentials: s.credentials,
            headers: Object.fromEntries(s.headers),
          })),
        ).toEqual([
          {
            url: "https://storage.test/signed?sig=1",
            credentials: "omit",
            headers: { accept: "*/*" },
          },
          { url: "https://cdn.test/signed?sig=2", credentials: "omit", headers: { accept: "*/*" } },
        ]);
      }
    },
  );

  test.each(downloads)(
    "%s redirected to http on another host is moved and sends nothing there",
    async (_name, op, input) => {
      const server = await listen((path) =>
        path.startsWith("/files/")
          ? { status: 200, body: "file bytes" }
          : to(`http://localhost:${server.port}/files/a.txt`),
      );
      const error = await failure(engineAt(`${server.origin}/redmine`).call(op, input));

      expect(error.data).toEqual({
        kind: "moved",
        status: 302,
        location: `http://localhost:${server.port}/files/a.txt`,
        hint: "A download follows a redirect outside baseUrl only to https.",
      });
      expect(server.seen).toHaveLength(1);
    },
  );

  test.each(downloads)(
    "%s redirected to https with a user name in its address is moved and sends nothing there",
    async (_name, op, input) => {
      const server = await listen(() => to("https://tracker.test@evil.test/x"));
      const tls = stubTls(() => ({ status: 200, body: "file bytes" }));
      const error = await failure(
        engineAt(`${server.origin}/redmine`, { fetch: tls.fetch }).call(op, input),
      );

      expect(error.data).toMatchObject({
        kind: "moved",
        status: 302,
        hint: "The client follows no redirect to an address with a user name or password.",
      });
      expect(tls.seen).toEqual([]);
    },
  );

  test.each(downloads)(
    "%s whose storage answers 401 fails as http 401, with no refresh and no second request",
    async (_name, op, input) => {
      const server = await listen(() => to("https://storage.test/signed?sig=1"));
      const tls = stubTls(() => ({ status: 401, body: "signature expired" }));
      let refreshes = 0;
      const error = await failure(
        engineAt(`${server.origin}/redmine`, {
          auth: {
            bearer: {
              token: () => "token",
              refresh: () => {
                refreshes++;
                return "fresh";
              },
            },
          },
          fetch: tls.fetch,
          retry: { attempts: 2, baseMs: 1, maxMs: 1 },
        }).call(op, input),
      );

      expect(error.data).toEqual({ kind: "http", status: 401, body: "signature expired" });
      expect(refreshes).toBe(0);
      expect(server.seen).toHaveLength(1);
      expect(tls.seen).toHaveLength(1);
    },
  );

  test("a download redirected within baseUrl keeps the key", async () => {
    const server = await listen((path) =>
      path.endsWith("/b.txt")
        ? { status: 200, body: "file bytes" }
        : to("/redmine/attachments/download/7/b.txt"),
    );
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the engine returns unknown here; this op returns a Download
    const download = (await engineAt(`${server.origin}/redmine`).call(ops.downloadAttachmentFile, {
      attachment_id: 7,
      filename: "a.txt",
    })) as Download;

    expect(new TextDecoder().decode(await download.bytes())).toBe("file bytes");
    expect(server.seen.map((s) => [s.path, s.headers["x-redmine-api-key"]])).toEqual([
      ["/redmine/attachments/download/7/a.txt", KEY],
      ["/redmine/attachments/download/7/b.txt", KEY],
    ]);
  });
});

test("a browser's opaque redirect is moved without a location", async () => {
  const opaque = Object.defineProperties(new Response(null), {
    type: { value: "opaqueredirect" },
    status: { value: 0 },
  });
  const error = await failure(
    engineAt("https://tracker.test/redmine", { fetch: async () => opaque }).call(ops.getIssue, {
      issue_id: 1,
    }),
  );

  expect(error.data).toEqual({
    kind: "moved",
    status: 0,
    hint: "The browser hides where the server redirects, so the client follows no redirect. Check the server's real address.",
  });
  expect(error.message).toBe(
    "Redmine answered a redirect on getIssue. Nothing was sent there. The browser hides where the server redirects, so the client follows no redirect. Check the server's real address.",
  );
});
