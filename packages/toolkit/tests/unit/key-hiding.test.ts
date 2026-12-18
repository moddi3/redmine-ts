import type { Auth } from "@redmine-ts/sdk";
import { describe, expect, test } from "vite-plus/test";
import { createRedmineTools } from "../../src/index.ts";
import type { Observation } from "../../src/index.ts";

const HIDDEN = "[hidden by @redmine-ts/toolkit]";
const CREDENTIAL = "0d1e2a3d4b5e6e7f8a9b0c1d2e3f4a5b6c7d8e9f";
const REFRESHED = "7c6b5a4f3e2d1c0b9a8f7e6d5c4b3a2f1e0d9c8b";
const SHORT = "short-token";

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** Answers every request with the Authorization header it got, as a proxy that echoes it would. */
const echo: typeof fetch = async (_input, init) =>
  json({ received: new Headers(init?.headers).get("authorization") });

function tools(auth: Auth, fetch: typeof globalThis.fetch, observe?: (o: Observation) => void) {
  return createRedmineTools(
    { baseUrl: "http://redmine.test", auth, fetch, retry: { attempts: 0, baseMs: 0, maxMs: 0 } },
    { observe },
  );
}

describe("the URL that observe gets", () => {
  test.each([
    ["a query value", { path: "issues.json", query: { key: CREDENTIAL } }],
    ["a path segment", { path: `tokens/${CREDENTIAL}.json` }],
  ])("hides the credential in %s", async (_, args) => {
    const urls: Array<string> = [];
    const redmine = tools(
      { apiKey: CREDENTIAL },
      async () => json({}),
      (observation) => {
        if (observation.kind === "exchange") {
          urls.push(observation.url);
        }
      },
    );
    await redmine.call("raw_request", { method: "GET", ...args });
    expect(urls).toHaveLength(1);
    expect(urls[0]).not.toContain(CREDENTIAL);
    expect(urls[0]).toContain(HIDDEN);
  });

  test("keeps the URL as sent when the tools reveal keys", async () => {
    const urls: Array<string> = [];
    await createRedmineTools(
      { baseUrl: "http://redmine.test", auth: { apiKey: CREDENTIAL }, fetch: async () => json({}) },
      {
        dangerouslyRevealApiKeys: true,
        observe: (observation) =>
          void (observation.kind === "exchange" && urls.push(observation.url)),
      },
    ).call("raw_request", { method: "GET", path: "issues.json", query: { key: CREDENTIAL } });
    expect(urls).toEqual([`http://redmine.test/issues.json?key=${CREDENTIAL}`]);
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
    let refreshed = false;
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
          refresh: async () => {
            refreshed = true;
            return REFRESHED;
          },
        },
      },
      fetch,
    ).call("raw_request", { method: "GET", path: "echo.json" });
    expect(refreshed).toBe(true);
    expect(result.structuredContent).toEqual({
      response: { received: `Bearer ${HIDDEN}`, before: `Bearer ${HIDDEN}` },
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
