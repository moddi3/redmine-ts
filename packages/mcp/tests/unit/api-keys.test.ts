import { createRedmine } from "@redmine-ts/sdk";
import type { Download, Redmine } from "@redmine-ts/sdk";
import { catalog } from "@redmine-ts/sdk/catalog";
import { ProtocolError } from "@modelcontextprotocol/client";
import { assert, describe, expect, it } from "vite-plus/test";
import { hidingKeys, redactor } from "../../../toolkit/src/api-keys.ts";
import { lastJson } from "../connect.ts";
import { callError, callOk, json, serve } from "./harness.ts";
import { z } from "zod";

const ErrorBody = z.object({ body: z.string() });

const HIDDEN = "[hidden by @redmine-ts/toolkit]";
const KEY = "4f1c9e0b7a2d6e8f3b5c1a9d0e7f2b4c6a8d0e1f";
const OTHER_KEY = "9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b";
const CREDENTIAL = "0d1e2a3d4b5e6e7f8a9b0c1d2e3f4a5b6c7d8e9f";

const user = {
  id: 1,
  login: "admin",
  admin: true,
  firstname: "Redmine",
  lastname: "Admin",
  mail: "admin@example.net",
  created_on: "2026-01-01T00:00:00Z",
  updated_on: "2026-01-01T00:00:00Z",
  last_login_on: null,
  passwd_changed_on: null,
};

describe("API keys", () => {
  it.each([
    ["users_current", {}, "GET /users/current.json"],
    ["users_get", { user_id: 1 }, "GET /users/1.json"],
    ["my_account_get", {}, "GET /my/account.json"],
  ])("returns the placeholder for the key in %s", async (name, args, route) => {
    const { client } = await serve({ [route]: () => json({ user: { ...user, api_key: KEY } }) });
    const result = await callOk(client, name, args);
    expect(result.structuredContent).toEqual({ ...user, api_key: HIDDEN });
    expect(lastJson(result)).toEqual({ ...user, api_key: HIDDEN });
    expect(JSON.stringify(result)).not.toContain(KEY);
    const { tools } = await client.listTools();
    const schema = tools.find((tool) => tool.name === name)?.outputSchema;
    expect(Object.keys(schema?.properties ?? {})).toContain("api_key");
  });

  it("returns the placeholder for the key of a user that users_create made", async () => {
    const { client } = await serve({
      "POST /users.json": () => json({ user: { ...user, id: 9, api_key: KEY } }, 201),
    });
    const result = await callOk(client, "users_create", {
      login: "admin",
      firstname: "Redmine",
      lastname: "Admin",
      mail: "admin@example.net",
    });
    expect(result.structuredContent).toEqual({ ...user, id: 9, api_key: HIDDEN });
    expect(JSON.stringify(result)).not.toContain(KEY);
  });

  it("returns the placeholder for api_key at any depth of a raw_request response", async () => {
    const { client } = await serve({
      "GET /custom.json": () =>
        json({
          api_key: KEY,
          users: [{ id: 1, api_key: OTHER_KEY, groups: [{ id: 2, api_key: KEY }] }],
          plugin: { api_key: { value: KEY } },
          keys: { api_key: [KEY, OTHER_KEY] },
          numeric: { api_key: 4_815_162_342 },
          api_key_hint: "kept",
        }),
    });
    const result = await callOk(client, "raw_request", { method: "GET", path: "custom.json" });
    const response = {
      api_key: HIDDEN,
      users: [{ id: 1, api_key: HIDDEN, groups: [{ id: 2, api_key: HIDDEN }] }],
      plugin: { api_key: HIDDEN },
      keys: { api_key: HIDDEN },
      numeric: { api_key: HIDDEN },
      api_key_hint: "kept",
    };
    expect(result.structuredContent).toEqual({ response });
    expect(lastJson(result)).toEqual({ response });
    expect(JSON.stringify(result)).not.toContain(KEY);
    expect(JSON.stringify(result)).not.toContain(OTHER_KEY);
  });

  it("returns the placeholder for api_key in the JSON body of an http error", async () => {
    const { client } = await serve({
      "GET /custom.json": () =>
        json({ user: { id: 1, api_key: KEY }, users: [{ api_key: OTHER_KEY }] }, 400),
    });
    const result = await callError(client, "raw_request", { method: "GET", path: "custom.json" });
    expect(lastJson(result)).toMatchObject({
      kind: "http",
      status: 400,
      body: JSON.stringify({ user: { id: 1, api_key: HIDDEN }, users: [{ api_key: HIDDEN }] }),
    });
    expect(JSON.stringify(result)).not.toContain(KEY);
    expect(JSON.stringify(result)).not.toContain(OTHER_KEY);
  });

  it("hides api_key values in an http error body longer than the 2 KiB the client keeps of it", async () => {
    const quoted = String.raw`SECRET\"TAIL`;
    const head = `{"user": {"api_key" : "${quoted}"}, "padding": "`;
    const cutAt = 2048 - 20;
    const tail = '", "api_key":"';
    const body = `${head}${"x".repeat(cutAt - head.length - tail.length)}${tail}${KEY}"}`;
    const { client } = await serve({
      "GET /custom.json": () =>
        new Response(body, { status: 400, headers: { "content-type": "application/json" } }),
    });
    const result = await callError(client, "raw_request", { method: "GET", path: "custom.json" });
    const sent = ErrorBody.parse(lastJson(result)).body;
    expect(sent).toContain(`{"user":{"api_key":"${HIDDEN}"}`);
    for (const part of ["SECRET", "TAIL", KEY.slice(0, 20)]) {
      expect(JSON.stringify(result)).not.toContain(part);
    }
  });

  it("returns the placeholder in the error of the issue resource", async () => {
    const { client } = await serve({
      "GET /issues/7.json": () => json({ user: { id: 1, api_key: KEY } }, 400),
    });
    const rejection = await client.readResource({ uri: "redmine://issues/7" }).then(
      () => expect.unreachable("resources/read should fail"),
      (error: unknown) => error,
    );
    assert(rejection instanceof ProtocolError);
    const { message, data } = rejection;
    expect(data).toMatchObject({
      kind: "http",
      status: 400,
      body: JSON.stringify({ user: { id: 1, api_key: HIDDEN } }),
    });
    expect(JSON.stringify({ message, data })).not.toContain(KEY);
  });

  it.each([
    ["API key", { apiKey: CREDENTIAL }],
    ["OAuth token", { bearer: CREDENTIAL }],
  ])("hides the request's own %s wherever Redmine echoes it", async (_, auth) => {
    const { client } = await serve(
      {
        "GET /echo.json": () => json({ headers: { "X-Redmine-API-Key": CREDENTIAL } }),
        "GET /refused.json": () => json({ error: `Token ${CREDENTIAL} is not allowed` }, 400),
      },
      { auth },
    );
    const echoed = await callOk(client, "raw_request", { method: "GET", path: "echo.json" });
    expect(echoed.structuredContent).toEqual({
      response: { headers: { "X-Redmine-API-Key": HIDDEN } },
    });
    expect(JSON.stringify(echoed)).not.toContain(CREDENTIAL);
    const refused = await callError(client, "raw_request", { method: "GET", path: "refused.json" });
    expect(lastJson(refused)).toMatchObject({
      body: JSON.stringify({ error: `Token ${HIDDEN} is not allowed` }),
    });
    expect(JSON.stringify(refused)).not.toContain(CREDENTIAL);
  });

  it("leaves a credential shorter than 20 characters in the text", async () => {
    const { client } = await serve(
      { "GET /refused.json": () => json({ error: "Token short-key is not allowed" }, 400) },
      { auth: { apiKey: "short-key" } },
    );
    const result = await callError(client, "raw_request", { method: "GET", path: "refused.json" });
    expect(lastJson(result)).toMatchObject({
      body: JSON.stringify({ error: "Token short-key is not allowed" }),
    });
  });

  it("hides nothing with dangerouslyRevealApiKeys", async () => {
    const page = `<pre>{"api_key":"${OTHER_KEY}","received":"${CREDENTIAL}"}</pre>`;
    const { client } = await serve(
      {
        "GET /users/current.json": () => json({ user: { ...user, api_key: KEY } }),
        "GET /refused.json": () =>
          json({ user: { api_key: OTHER_KEY }, received: CREDENTIAL }, 400),
        "GET /page.json": () =>
          new Response(page, { status: 500, headers: { "content-type": "text/html" } }),
      },
      { auth: { apiKey: CREDENTIAL } },
      { dangerouslyRevealApiKeys: true },
    );
    const current = await callOk(client, "users_current", {});
    expect(current.structuredContent).toEqual({ ...user, api_key: KEY });
    const refused = await callError(client, "raw_request", { method: "GET", path: "refused.json" });
    expect(lastJson(refused)).toMatchObject({
      body: JSON.stringify({ user: { api_key: OTHER_KEY }, received: CREDENTIAL }),
    });
    const failed = await callError(client, "raw_request", { method: "GET", path: "page.json" });
    expect(lastJson(failed)).toMatchObject({ status: 500, body: page });
  });
});

describe("api_key in an error body that is not JSON", () => {
  it.each([
    [
      "an HTML page",
      "text/html",
      `<html><body><pre>{"user":{"id":3,"api_key":"${OTHER_KEY}"}}</pre></body></html>`,
    ],
    [
      "plain text with a JSON snippet",
      "text/plain",
      `ActionView::Template::Error while rendering {"api_key": "${OTHER_KEY}", "login": "jsmith"}`,
    ],
    [
      "JSON that a proxy cut inside the key",
      "application/json",
      `{"user":{"id":3,"api_key":"${OTHER_KEY.slice(0, 25)}`,
    ],
  ])("returns the placeholder for api_key in %s", async (_, type, body) => {
    const { client } = await serve({
      "GET /custom.json": () =>
        new Response(body, { status: 500, headers: { "content-type": type } }),
    });
    const result = await callError(client, "raw_request", { method: "GET", path: "custom.json" });
    expect(lastJson(result)).toMatchObject({ kind: "http", status: 500 });
    expect(ErrorBody.parse(lastJson(result)).body).toContain(`"api_key"`);
    expect(JSON.stringify(result)).toContain(HIDDEN);
    expect(JSON.stringify(result)).not.toContain(OTHER_KEY.slice(0, 20));
  });
});

describe("hidingKeys", () => {
  const redact = redactor({ apiKey: CREDENTIAL });
  const body = JSON.stringify({ user: { api_key: OTHER_KEY }, echoed: CREDENTIAL });
  const answer = () =>
    new Response(body, {
      headers: {
        "content-type": "application/json",
        "content-encoding": "gzip",
        "content-length": String(new TextEncoder().encode(body).length),
      },
    });
  const url = "http://redmine.test/users/1.json";

  it.each([
    ["a Request", () => [new Request(url, { headers: { Accept: "application/json" } })] as const],
    ["Accept in other case", () => [url, { headers: { Accept: "Application/JSON" } }] as const],
    [
      "Accept with a charset",
      () => [url, { headers: { Accept: "application/json; charset=utf-8" } }] as const,
    ],
    ["no Accept", () => [url, {}] as const],
    [
      "Accept that lists */* after JSON",
      () => [url, { headers: { Accept: "application/json, */*" } }] as const,
    ],
    ["Accept */* with a q", () => [url, { headers: { Accept: "*/*;q=0.1" } }] as const],
    [
      "Accept that lists */* first",
      () => [url, { headers: { Accept: "*/*, application/json" } }] as const,
    ],
    ["Accept image/*", () => [url, { headers: { Accept: "image/*" } }] as const],
    ["Accept text/plain", () => [url, { headers: { Accept: "text/plain" } }] as const],
    ["a Request with no Accept", () => [new Request(url)] as const],
    [
      "a Request that asks for */*",
      () => [new Request(url, { headers: { Accept: "*/*" } })] as const,
    ],
    [
      "a Request whose init asks for */*",
      () => [new Request(url), { headers: { Accept: "*/*" } }] as const,
    ],
    [
      "Accept */*, as the SDK asks for a download",
      () => [url, { headers: { Accept: "*/*" } }] as const,
    ],
  ])("hides both keys in an answer to %s", async (_, args) => {
    const [input, init] = args();
    const text = await (await hidingKeys(async () => answer(), redact)(input, init)).text();
    expect(text).not.toContain(OTHER_KEY);
    expect(text).not.toContain(CREDENTIAL);
  });

  it("passes a success through with errorsOnly, whatever the request asks for", async () => {
    const response = await hidingKeys(async () => answer(), redact, { errorsOnly: true })(url, {
      headers: { Accept: "application/json" },
    });
    expect(await response.text()).toBe(body);
  });

  it("hides both keys in an error with errorsOnly", async () => {
    const response = await hidingKeys(async () => new Response(body, { status: 500 }), redact, {
      errorsOnly: true,
    })(url, { headers: { Accept: "*/*" } });
    const text = await response.text();
    expect(text).not.toContain(OTHER_KEY);
    expect(text).not.toContain(CREDENTIAL);
  });

  it("hides the rest of an api_key value after an escaped quote in a body that is not JSON", async () => {
    const page = (value: string) => `<pre>{"api_key":"${value}"}</pre>`;
    const response = await hidingKeys(
      async () => new Response(page(`ab\\"${OTHER_KEY}`), { status: 500 }),
      redact,
    )(url, {});
    expect(await response.text()).toBe(page(HIDDEN));
  });

  it("drops content-encoding and content-length from an answer it rewrites", async () => {
    const response = await hidingKeys(async () => answer(), redact)(url, {
      headers: { Accept: "application/json" },
    });
    expect(answer().headers.get("content-length")).toBe(String(body.length));
    expect(response.headers.get("content-encoding")).toBeNull();
    expect(response.headers.get("content-length")).toBeNull();
    expect(response.headers.get("content-type")).toBe("application/json");
  });

  const nonUtf8AroundKey = new Uint8Array([
    0xff,
    0xfe,
    ...new TextEncoder().encode(`api_key ${CREDENTIAL}`),
    0x80,
  ]);
  const downloads = catalog.filter((entry) => entry.output.kind === "binary");
  const downloadCalls = new Map<string, (rm: Redmine) => Promise<Download>>([
    ["downloadAttachment", (rm) => rm.attachments.download({ id: 30, filename: "settings.json" })],
    ["downloadAttachmentThumbnail", (rm) => rm.attachments.thumbnail({ id: 30 })],
  ]);

  it.each(downloads.map((entry) => [entry.id, entry] as const))(
    "leaves the bytes of %s unchanged with errorsOnly",
    async (_, entry) => {
      const rm = createRedmine({
        baseUrl: "http://redmine.test",
        auth: { apiKey: CREDENTIAL },
        fetch: hidingKeys(async () => new Response(nonUtf8AroundKey), redact, { errorsOnly: true }),
      });
      const call = downloadCalls.get(entry.id);
      assert(call, `no call for the catalog's ${entry.namespace}.${entry.verb}`);
      const download = await call(rm);
      expect(await download.bytes()).toEqual(nonUtf8AroundKey);
    },
  );

  it("finds the SDK's downloads in its catalog", () => {
    expect(downloads).not.toHaveLength(0);
  });
});
