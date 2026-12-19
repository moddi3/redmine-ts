import { describe, expect, test } from "vite-plus/test";
import type { Auth, SdkEvent } from "../../src/core/config.ts";
import type { Download } from "../../src/core/files.ts";
import { createRedmine } from "../../src/redmine.ts";
import { BASE_URL, failure, fakeFetch, json, testEngine } from "./fixtures/fake-fetch.ts";
import type { Responder } from "./fixtures/fake-fetch.ts";
import { ops } from "./fixtures/registry.ts";

const KEY = "SYNTHETIC-KEY-0123456789abcdef0123";
const TOKEN = "SYNTHETIC+TOKEN/0123456789=";
const SIGNATURE = "SYNTHETIC-SIGNATURE-abcdef";

const to = (location: string, status = 302): Response =>
  new Response(null, { status, headers: { location } });

function observed(auth: Auth, respond: Responder) {
  const events: Array<SdkEvent> = [];
  const fake = fakeFetch(respond);
  const rm = createRedmine({
    baseUrl: BASE_URL,
    auth,
    fetch: fake.fetch,
    retry: false,
    onEvent: (event) => events.push(event),
  });
  const urls = () => events.flatMap((e) => (e.type === "request" ? [e.url] : []));
  return { rm, events, urls, requests: fake.requests };
}

describe("request events within baseUrl", () => {
  test("mask the API key that a raw request puts in its path", async () => {
    const { rm, events, urls, requests } = observed({ apiKey: KEY }, () => json({ issues: [] }));
    await rm.request({ method: "GET", path: `issues.json?key=${KEY}&status_id=open` });

    expect(requests[0]?.url.searchParams.get("key")).toBe(KEY);
    expect(urls()).toEqual([`${BASE_URL}/issues.json?key=REDACTED&status_id=open`]);
    expect(JSON.stringify(events)).not.toContain(KEY);
  });

  test("mask the bearer token as it is and percent-encoded", async () => {
    const { rm, events, urls } = observed({ bearer: { token: () => TOKEN } }, () =>
      json({ issues: [] }),
    );
    await rm.request({
      method: "GET",
      path: `issues.json?a=${encodeURIComponent(TOKEN)}&b=${TOKEN}`,
    });

    expect(urls()).toEqual([`${BASE_URL}/issues.json?a=REDACTED&b=REDACTED`]);
    expect(JSON.stringify(events)).not.toContain(encodeURIComponent(TOKEN));
    expect(JSON.stringify(events)).not.toContain(TOKEN);
  });

  test("mask a key query parameter that auth did not send", async () => {
    const { rm, events, urls } = observed({ bearer: { token: () => TOKEN } }, () =>
      json({ issues: [] }),
    );
    await rm.request({ method: "GET", path: `issues.json?key=${KEY}&status_id=open` });

    expect(urls()).toEqual([`${BASE_URL}/issues.json?key=REDACTED&status_id=open`]);
    expect(JSON.stringify(events)).not.toContain(KEY);
  });

  test("mask a token as a query value decodes, whatever its encoding", async () => {
    const token = "SYNTHETIC token~!'()*+/=0123456789";
    const { rm, events, urls } = observed({ bearer: { token: () => token } }, () =>
      json({ issues: [] }),
    );
    const mixedHex = encodeURIComponent(token).replaceAll("%2F", "%2f");
    await rm.request({ method: "GET", path: "issues.json", query: { a: token } });
    await rm.request({ method: "GET", path: `issues.json?b=${mixedHex}&c=open` });

    expect(urls()).toEqual([
      `${BASE_URL}/issues.json?a=REDACTED`,
      `${BASE_URL}/issues.json?b=REDACTED&c=open`,
    ]);
    expect(JSON.stringify(events)).not.toContain("SYNTHETIC");
  });

  test("mask a credential in the path", async () => {
    const { rm, urls } = observed({ apiKey: KEY }, () => json({ issues: [] }));
    await rm.request({ method: "GET", path: `projects/${encodeURIComponent(KEY)}/issues.json` });

    expect(urls()).toEqual([`${BASE_URL}/projects/REDACTED/issues.json`]);
  });

  test("keep a URL that holds no credential as it is", async () => {
    const { rm, urls } = observed({ apiKey: KEY }, () => json({ issues: [] }));
    await rm.request({ method: "GET", path: "issues.json?status_id=open&subject=~a%20b" });

    expect(urls()).toEqual([`${BASE_URL}/issues.json?status_id=open&subject=~a%20b`]);
  });
});

describe("a refused redirect under baseUrl", () => {
  test("masks the user name, the password and the key of its location in the event", async () => {
    const events: Array<SdkEvent> = [];
    const location = `${BASE_URL.replace("://", "://jsmith:s3cret@")}/issues.json?key=${KEY}`;
    const { call } = testEngine(() => to(location), {
      auth: { basic: { login: "jsmith", password: "s3cret" } },
      onEvent: (event) => events.push(event),
    });
    const error = await failure(call(ops.getIssue, { issue_id: 1 }));

    expect(error.data).toMatchObject({ kind: "moved", location: new URL(location).href });
    expect(JSON.stringify(events)).not.toContain("s3cret");
    expect(JSON.stringify(events)).not.toContain(KEY);
  });
});

describe("a download redirected outside baseUrl", () => {
  test("shows the storage hops with their query and fragment masked", async () => {
    const events: Array<SdkEvent> = [];
    const { call, requests } = testEngine(
      (request) =>
        request.url.host === "storage.test"
          ? to(`https://cdn.test/file?sig=${SIGNATURE}#part`, 307)
          : request.url.host === "cdn.test"
            ? new Response("file bytes", { status: 200 })
            : to(`https://storage.test/signed?sig=${SIGNATURE}&expires=1`),
      { auth: { apiKey: KEY }, onEvent: (event) => events.push(event) },
    );
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the test engine returns unknown; this op returns a Download
    const download = (await call(ops.downloadAttachmentFile, {
      attachment_id: 7,
      filename: "a.txt",
    })) as Download;

    expect(new TextDecoder().decode(await download.bytes())).toBe("file bytes");
    expect(requests.map((r) => r.url.searchParams.get("sig"))).toEqual([
      null,
      SIGNATURE,
      SIGNATURE,
    ]);
    expect(events.flatMap((e) => (e.type === "request" ? [e.url] : []))).toEqual([
      `${BASE_URL}/attachments/download/7/a.txt`,
      "https://storage.test/signed?REDACTED",
      "https://cdn.test/file?REDACTED#REDACTED",
    ]);
    expect(JSON.stringify(events)).not.toContain(SIGNATURE);
  });

  test("a refused redirect keeps its location in the thrown error and masks it in the event", async () => {
    const events: Array<SdkEvent> = [];
    const location = `http://user:pass@files.test/a.txt?sig=${SIGNATURE}`;
    const { call } = testEngine(() => to(location), {
      onEvent: (event) => events.push(event),
    });
    const error = await failure(
      call(ops.downloadAttachmentFile, { attachment_id: 7, filename: "a.txt" }),
    );

    expect(error.data).toMatchObject({ kind: "moved", location: new URL(location).href });
    const event = events.find((e) => e.type === "error");
    expect(event?.type === "error" && event.error.data).toMatchObject({
      kind: "moved",
      location: "http://REDACTED:REDACTED@files.test/a.txt?REDACTED",
    });
    expect(event?.type === "error" && event.error.message).not.toContain(SIGNATURE);
    expect(JSON.stringify(events)).not.toContain(SIGNATURE);
  });
});
