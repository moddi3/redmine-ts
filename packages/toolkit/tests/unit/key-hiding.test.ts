import type { Auth } from "@redmine-ts/sdk";
import { describe, expect, test } from "vite-plus/test";
import { createRedmineTools } from "../../src/index.ts";
import type { JsonObject, RedmineToolsOptions } from "../../src/index.ts";

const HIDDEN = "[hidden by @redmine-ts/toolkit]";
const CREDENTIAL = "0d1e2a3d4b5e6e7f8a9b0c1d2e3f4a5b6c7d8e9f";
const REFRESHED = "7c6b5a4f3e2d1c0b9a8f7e6d5c4b3a2f1e0d9c8b";
const SHORT = "short-token";

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** Answers every request with the Authorization header it got, as a proxy that echoes it would. */
const echo: typeof fetch = async (_input, init) =>
  json({ received: new Headers(init?.headers).get("authorization") });

function tools(auth: Auth, fetch: typeof globalThis.fetch, options?: RedmineToolsOptions) {
  return createRedmineTools(
    { baseUrl: "http://redmine.test", auth, fetch, retry: { attempts: 0, baseMs: 0, maxMs: 0 } },
    options,
  );
}

async function observedUrls(
  args: JsonObject,
  options?: RedmineToolsOptions,
): Promise<Array<string>> {
  const urls: Array<string> = [];
  await tools({ apiKey: CREDENTIAL }, async () => json({}), {
    ...options,
    observe: (observation) => {
      if (observation.kind === "exchange") {
        urls.push(observation.url);
      }
    },
  }).call("raw_request", { method: "GET", ...args });
  return urls;
}

describe("the URL that observe gets", () => {
  test.each([
    [
      "a query value",
      { path: "issues.json", query: { key: CREDENTIAL } },
      `issues.json?key=${HIDDEN}`,
    ],
    ["a path segment", { path: `tokens/${CREDENTIAL}.json` }, `tokens/${HIDDEN}.json`],
  ])("hides the credential in %s", async (_, args, path) => {
    expect(await observedUrls(args)).toEqual([`http://redmine.test/${path}`]);
  });

  test("keeps the URL as sent when the tools reveal keys", async () => {
    const args = { path: "issues.json", query: { key: CREDENTIAL } };
    expect(await observedUrls(args, { dangerouslyRevealApiKeys: true })).toEqual([
      `http://redmine.test/issues.json?key=${CREDENTIAL}`,
    ]);
  });
});

describe("a bearer token from a function", () => {
  test("is hidden where a response repeats it", async () => {
    const result = await tools({ bearer: { token: () => CREDENTIAL } }, echo).call("raw_request", {
      method: "GET",
      path: "echo.json",
    });
    expect(result.structuredContent).toEqual({ response: { received: `Bearer ${HIDDEN}` } });
    expect(JSON.stringify(result)).not.toContain(CREDENTIAL);
  });

  test("is hidden after a refresh, and so is the token it replaced", async () => {
    const fetch: typeof globalThis.fetch = async (_input, init) => {
      const sent = new Headers(init?.headers).get("authorization");
      return sent === `Bearer ${REFRESHED}`
        ? json({ received: sent, before: `Bearer ${CREDENTIAL}` })
        : json({ error: "expired" }, 401);
    };
    const result = await tools(
      {
        bearer: {
          token: async () => CREDENTIAL,
          refresh: async () => REFRESHED,
        },
      },
      fetch,
    ).call("raw_request", { method: "GET", path: "echo.json" });
    expect(result.structuredContent).toEqual({
      response: { received: `Bearer ${HIDDEN}`, before: `Bearer ${HIDDEN}` },
    });
  });

  test("stays hidden while it is one of the source's 16 newest tokens", async () => {
    const mint = (n: number) => `${n}`.padStart(40, "a");
    let count = 0;
    const minting = tools({ bearer: { token: () => mint(count++) } }, async () =>
      json({ minted: Array.from({ length: count }, (_, n) => mint(n)) }),
    );
    for (let call = 1; call < 20; call++) {
      await minting.call("raw_request", { method: "GET", path: "echo.json" });
    }
    const result = await minting.call("raw_request", { method: "GET", path: "echo.json" });
    expect(result.structuredContent).toEqual({
      response: { minted: [0, 1, 2, 3].map(mint).concat(Array(16).fill(HIDDEN)) },
    });
  });

  test("stays when it is shorter than 20 characters", async () => {
    const result = await tools({ bearer: { token: () => SHORT } }, echo).call("raw_request", {
      method: "GET",
      path: "echo.json",
    });
    expect(result.structuredContent).toEqual({ response: { received: `Bearer ${SHORT}` } });
  });

  test("is hidden only in the tools of the source that returned it", async () => {
    const mine = tools({ bearer: { token: () => CREDENTIAL } }, echo);
    await mine.call("raw_request", { method: "GET", path: "echo.json" });
    const theirs = tools({ bearer: { token: () => REFRESHED } }, async () =>
      json({ quoted: CREDENTIAL }),
    );
    const result = await theirs.call("raw_request", { method: "GET", path: "echo.json" });
    expect(result.structuredContent).toEqual({ response: { quoted: CREDENTIAL } });
  });
});

describe("a browser's opaque redirect", () => {
  test.each([
    ["hiding keys", undefined],
    ["revealing keys", { dangerouslyRevealApiKeys: true }],
  ])("is moved without a location after one request, %s", async (_name, options) => {
    let requests = 0;
    const opaque: typeof fetch = async () => {
      requests++;
      return Object.defineProperties(new Response(null), {
        type: { value: "opaqueredirect" },
        status: { value: 0 },
        ok: { value: false },
      });
    };
    const result = await createRedmineTools(
      {
        baseUrl: "https://redmine.test",
        auth: { apiKey: CREDENTIAL },
        fetch: opaque,
        retry: { attempts: 2, baseMs: 0, maxMs: 0 },
      },
      options,
    ).call("issues_get", { issue_id: 1 });
    const last = result.content.at(-1);
    const error: unknown = JSON.parse(last?.type === "text" ? last.text : "null");

    expect(result.isError).toBe(true);
    expect(error).toMatchObject({ kind: "moved", status: 0 });
    expect(error).not.toHaveProperty("location");
    expect(requests).toBe(1);
  });
});

describe("text_edit and a credential that hiding another forms in the text", () => {
  /** The newer token starts with the end of the placeholder, so hiding the older one forms it in the text. */
  const OLDER = "fake-token-aaaaaaaaaaaaaaaaaaaa";
  const TAIL = "fake-tail-bbbbbbbbbbbb";
  const NEWER = `toolkit]${TAIL}`;

  test("returns an error result and writes nothing", async () => {
    let tokens = 0;
    const writes: Array<string> = [];
    const fetch: typeof globalThis.fetch = async (input, init) => {
      if (init?.method !== undefined && init.method !== "GET") {
        writes.push(`${init.method} ${String(input)}`);
        return new Response(null, { status: 204 });
      }
      return json({ issue: { id: 7, description: `${OLDER}${TAIL}`, journals: [] } });
    };
    const theirs = tools({ bearer: { token: () => (tokens++ === 0 ? OLDER : NEWER) } }, fetch);
    await theirs.call("raw_request", { method: "GET", path: "issues/7.json" });

    const result = await theirs.call("text_edit", {
      uri: "redmine://issues/7/description",
      hash: "sha256:0",
      edits: [{ old: "fake", new: "real" }],
    });

    const last = result.content.at(-1);
    expect(result.isError).toBe(true);
    expect(JSON.parse(last?.type === "text" ? last.text : "null")).toMatchObject({
      kind: "invalid_input",
    });
    expect(JSON.stringify(result)).not.toContain(OLDER);
    expect(JSON.stringify(result)).not.toContain(NEWER);
    expect(writes).toEqual([]);
  });
});
