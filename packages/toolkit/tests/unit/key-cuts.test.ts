import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as fc from "fast-check";
import { afterAll, assert, describe, expect, test } from "vite-plus/test";
import { createRedmineTools } from "../../src/index.ts";
import type { JsonObject, RedmineToolsOptions } from "../../src/index.ts";
import { localFiles } from "../../src/node.ts";
import { TextRange } from "../../src/text-range.ts";
import { settings } from "../../../sdk/tests/properties.ts";

const HIDDEN = "[hidden by @redmine-ts/toolkit]";

type Route = () => Response;

type Routes = Record<string, Route>;

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** What the fake Redmine answers, by method and path; each run of the property sets its own. */
let routes: Routes = {};

const fetch: typeof globalThis.fetch = async (input, init) => {
  const request = new Request(input, init);
  const route = routes[`${request.method} ${new URL(request.url).pathname}`];
  return route?.() ?? json({}, 404);
};

const dir = mkdtempSync(join(tmpdir(), "key-cuts-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** Every key in a run is the credential of these tools, so the tools are built once per budget. */
let key = "";

function toolsWith(options: RedmineToolsOptions) {
  return createRedmineTools(
    {
      baseUrl: "http://redmine.test",
      auth: {
        bearer: { token: () => key },
      },
      fetch,
      retry: { attempts: 0, baseMs: 0, maxMs: 0 },
    },
    options,
  );
}

const BUDGET = 5000;
const small = toolsWith({ maxResultBytes: BUDGET });
const tiny = toolsWith({ maxResultBytes: 1000 });
const plain = toolsWith({ files: localFiles(dir) });

/** The characters of an overview: an eighth of the budget as JSON, its two quotes included. */
const overviewAt = (budget: number) => budget / 8 - 2;
const OVERVIEW = overviewAt(BUDGET);
const RESOURCE_OVERVIEW = overviewAt(32_000);
const PAST_OVERVIEW = RESOURCE_OVERVIEW + 2000;
/** The client keeps the first 2 KiB of a failed response's body. */
const ERROR_KEPT = 2048;

const keyAt = (at: number, length: number, fill = "z") =>
  `${fill.repeat(at)}${key}${fill.repeat(Math.max(0, length - at - key.length))}`;

function journal(id: number, notes: string, details: Array<JsonObject> = []) {
  return {
    id,
    user: { id: 1, name: "Redmine Admin" },
    notes,
    created_on: "2026-10-01T10:00:00Z",
    updated_on: "2026-10-01T10:00:00Z",
    private_notes: false,
    details,
  };
}

function issue(fields: JsonObject) {
  return {
    id: 7,
    project: { id: 1, name: "Web" },
    tracker: { id: 1, name: "Bug" },
    status: { id: 2, name: "Open", is_closed: false },
    priority: { id: 2, name: "Normal" },
    author: { id: 1, name: "Redmine Admin" },
    subject: "Login fails",
    description: "",
    created_on: "2026-10-01T10:00:00Z",
    updated_on: "2026-10-02T10:00:00Z",
    journals: [],
    allowed_statuses: [],
    ...fields,
  };
}

const issueRoutes = (fields: JsonObject) => ({
  "GET /issues/7.json": () => json({ issue: issue(fields) }),
  "GET /issues.json": () => json({ issues: [], total_count: 0, offset: 0, limit: 100 }),
});

const descriptionEdit = (from: string, to: string) =>
  journal(1, "", [{ property: "attr", name: "description", old_value: from, new_value: to }]);

const REMOVED_LINES = 40;
const LINE_LENGTH = 100;
const NUMBER_WIDTH = 2;
/** The 1000 characters of a diff end inside this removed line, 57 characters into it. */
const LINE_CUT_BY_CHANGE_CAP = 9;
const CHANGE_CAP_CUTS_THAT_LINE_AT = 57;

function removedLinesWithKey(at: number): string {
  const numbered = (n: number, rest: string) => `${String(n).padStart(NUMBER_WIDTH, "0")}${rest}`;
  const lines = Array.from({ length: REMOVED_LINES }, (_, n) =>
    numbered(n, "z".repeat(LINE_LENGTH - NUMBER_WIDTH)),
  );
  lines[LINE_CUT_BY_CHANGE_CAP] = numbered(
    LINE_CUT_BY_CHANGE_CAP,
    keyAt(at - NUMBER_WIDTH, LINE_LENGTH - NUMBER_WIDTH),
  );
  return lines.join("\n");
}

/** A long line's excerpt starts 40 characters before its first change. */
const CHANGE_AT = 340;
const EXCERPT_LEAD = 40;
/** The characters of a raw_request response that fit a budget of 1000 bytes. */
const RAW_RESPONSE_KEPT = 302;
const LONG_LOG = 60_000;

function logRoutes(text: string) {
  const bytes = new TextEncoder().encode(text);
  return {
    "GET /attachments/40.json": () =>
      json({
        attachment: {
          id: 40,
          filename: "server.log",
          filesize: bytes.length,
          content_type: "text/plain",
          description: null,
          content_url: "http://redmine.test/attachments/download/40/server.log",
          author: { id: 1, name: "Redmine Admin" },
          created_on: "2026-10-01T10:00:00Z",
        },
      }),
    "GET /attachments/download/40/server.log": () => new Response(bytes),
  };
}

type Result = Awaited<ReturnType<typeof plain.call>>;

/** The text of a result, and the range of it when the text was cut. */
interface Part {
  readonly text: string;
  readonly range: TextRange | undefined;
}

function partOf(result: Result): Part {
  const { text, text_range: first, range } = result.structuredContent ?? {};
  assert(typeof text === "string", JSON.stringify(result));
  return { text, range: TextRange.optional().parse(first ?? range) };
}

/** Every text a model would read for the log, its first range and each text_read after it. */
async function readLog(text: string): Promise<Array<string>> {
  routes = logRoutes(text);
  const first = await plain.call("attachments_download", { attachment_id: 40 });
  const sent = [JSON.stringify(first)];
  let { text: part, range } = partOf(first);
  const parts = [part];
  while (range !== undefined && range.next_offset !== null) {
    const read = await plain.call("text_read", {
      uri: range.uri,
      offset: range.next_offset,
      hash: range.hash,
    });
    sent.push(JSON.stringify(read));
    ({ text: part, range } = partOf(read));
    parts.push(part);
  }
  expect(parts.join("")).toBe(text.replace(key, HIDDEN));
  return sent;
}

key = "Q".repeat(32);
routes = logRoutes("z".repeat(LONG_LOG));
/** Where the first range of a long log ends, which does not depend on the key. */
const logCut = partOf(await plain.call("attachments_download", { attachment_id: 40 })).range!
  .next_offset!;

const fileFailure = (body: string) => ({
  "GET /attachments/30.json": () =>
    json({
      attachment: {
        id: 30,
        filename: "settings.json",
        filesize: 100,
        content_type: "application/json",
        description: null,
        content_url: "http://redmine.test/attachments/download/30/settings.json",
        author: { id: 1, name: "Redmine Admin" },
        created_on: "2026-10-01T10:00:00Z",
      },
    }),
  "GET /attachments/download/30/settings.json": () =>
    new Response(body, { status: 500, headers: { "content-type": "text/plain" } }),
});

interface Cut {
  readonly name: string;
  /** Where the text is cut, in characters of the text that holds the key. */
  readonly cut: () => number | Promise<number>;
  /** Everything sent back for a text with the key at `at`, checked to have been cut. */
  readonly sent: (at: number) => Promise<Array<string>>;
}

async function sentOnce(call: () => Promise<object | undefined>, cutShows: string, fields: Routes) {
  routes = fields;
  const text = JSON.stringify(await call());
  expect(text).toContain(cutShows);
  return [text];
}

const context = (args: JsonObject) => () => small.call("issue_context", { issue_id: 7, ...args });
const resource = () => plain.readText("redmine://issues/7");

/** Each place where the toolkit cuts a text that a model reads, as the server's tests enumerated them. */
const CUTS: ReadonlyArray<Cut> = [
  {
    name: "a description cut to its overview",
    cut: () => OVERVIEW,
    sent: (at) =>
      sentOnce(
        context({ journals: 0 }),
        '"description_range"',
        issueRoutes({ description: keyAt(at, PAST_OVERVIEW) }),
      ),
  },
  {
    name: "a note cut to its overview",
    cut: () => OVERVIEW,
    sent: (at) =>
      sentOnce(
        context({ journals: 1 }),
        '"notes_range"',
        issueRoutes({ journals: [journal(1, keyAt(at, PAST_OVERVIEW))] }),
      ),
  },
  {
    name: "a journal's diff stopped at 1000 characters",
    cut: () => CHANGE_CAP_CUTS_THAT_LINE_AT,
    sent: (at) =>
      sentOnce(
        context({ journals: 1 }),
        '"journal_uri"',
        issueRoutes({ journals: [descriptionEdit(removedLinesWithKey(at), "")] }),
      ),
  },
  {
    name: "a custom field's diff stopped at 1000 characters",
    cut: () => CHANGE_CAP_CUTS_THAT_LINE_AT,
    sent: (at) =>
      sentOnce(
        context({ journals: 1 }),
        '"field":"Steps"',
        issueRoutes({
          custom_fields: [{ id: 5, name: "Steps", value: "" }],
          journals: [
            journal(1, "", [
              { property: "cf", name: "5", old_value: removedLinesWithKey(at), new_value: "" },
            ]),
          ],
        }),
      ),
  },
  {
    name: "the excerpt of a long line, cut 40 characters before its change",
    cut: () => CHANGE_AT - EXCERPT_LEAD,
    sent: (at) => {
      const old = keyAt(at, 700, "y");
      const edited = `${old.slice(0, CHANGE_AT)}CHANGED${old.slice(CHANGE_AT)}`;
      return sentOnce(
        context({ journals: 1 }),
        "…",
        issueRoutes({ journals: [descriptionEdit(old, edited)] }),
      );
    },
  },
  {
    name: "a description on one line past 350 characters, which shows as a diff",
    cut: () => 350,
    sent: (at) =>
      sentOnce(
        context({ journals: 1 }),
        '"diff"',
        issueRoutes({ journals: [descriptionEdit("Login fails", keyAt(at, 360, "y"))] }),
      ),
  },
  {
    name: "the issue resource",
    cut: () => RESOURCE_OVERVIEW,
    sent: (at) =>
      sentOnce(
        resource,
        `[shown ${RESOURCE_OVERVIEW} of`,
        issueRoutes({ description: keyAt(at, PAST_OVERVIEW) }),
      ),
  },
  {
    name: "a note in the issue resource",
    cut: () => RESOURCE_OVERVIEW,
    sent: (at) =>
      sentOnce(
        resource,
        `[shown ${RESOURCE_OVERVIEW} of`,
        issueRoutes({ journals: [journal(1, keyAt(at, PAST_OVERVIEW))] }),
      ),
  },
  {
    name: "the start of a raw_request response over the budget",
    cut: () => RAW_RESPONSE_KEPT - '{"text":"'.length,
    sent: (at) =>
      sentOnce(
        () => tiny.call("raw_request", { method: "GET", path: "custom.json" }),
        `"next_offset":${RAW_RESPONSE_KEPT}`,
        { "GET /custom.json": () => json({ text: keyAt(at, 4000) }) },
      ),
  },
  {
    name: "a JSON error body that the client cuts at 2 KiB",
    cut: () => ERROR_KEPT - '{"error":"'.length,
    sent: (at) =>
      sentOnce(
        () => plain.call("raw_request", { method: "GET", path: "custom.json" }),
        "Redmine answered 400",
        { "GET /custom.json": () => json({ error: keyAt(at, 3000) }, 400) },
      ),
  },
  {
    name: "an HTML error page that the client cuts at 2 KiB",
    cut: () => ERROR_KEPT,
    sent: (at) =>
      sentOnce(
        () => plain.call("raw_request", { method: "GET", path: "custom.json" }),
        "Redmine answered 500",
        {
          "GET /custom.json": () =>
            new Response(keyAt(at, 3000), {
              status: 500,
              headers: { "content-type": "text/html" },
            }),
        },
      ),
  },
  {
    name: "the failure of attachments_download, cut at 2 KiB",
    cut: () => ERROR_KEPT,
    sent: (at) =>
      sentOnce(
        () => plain.call("attachments_download", { attachment_id: 30 }),
        "Redmine answered 500",
        fileFailure(keyAt(at, 3000)),
      ),
  },
  {
    name: "the failure of attachments_save, cut at 2 KiB",
    cut: () => ERROR_KEPT,
    sent: (at) =>
      sentOnce(
        () => plain.call("attachments_save", { attachment_id: 30 }),
        "Redmine answered 500",
        fileFailure(keyAt(at, 3000)),
      ),
  },
  {
    name: "the ranges of a text attachment, from attachments_download and text_read",
    cut: () => logCut,
    sent: (at) => readLog(keyAt(at, LONG_LOG)),
  },
];

/** The parts of four letters of the key that `text` holds. */
function keyParts(text: string): Array<string> {
  const parts: Array<string> = [];
  for (let start = 0; start + 4 <= key.length; start++) {
    const part = key.slice(start, start + 4);
    if (text.includes(part)) {
      parts.push(part);
    }
  }
  return parts;
}

/** Capital letters only, which the JSON names and the fixed text of a result do not run four of. */
const keys = fc.string({
  unit: fc.constantFrom(..."ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("")),
  minLength: 32,
  maxLength: 40,
});

describe("the credential across a cut", () => {
  test("is hidden whole wherever the cut falls in it", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...CUTS.map((cut) => cut.name)),
        keys,
        fc.nat(),
        async (name, credential, place) => {
          const { cut, sent } = CUTS.find((one) => one.name === name)!;
          // From the key's last character just past the cut to its first just before it.
          const at = (await cut()) - credential.length + 1 + (place % (credential.length - 1));
          key = credential;
          for (const text of await sent(at)) {
            expect(keyParts(text), `${name}, key at ${at}`).toEqual([]);
          }
        },
      ),
      settings({
        runs: 400,
        because:
          "each run makes up to five tool calls; 400 runs still try each of the 14 cuts about 29 times",
      }),
    );
  });

  test("leaves the placeholder where the credential was in a text shown whole", async () => {
    key = "QvKwZjXpYmRbHgTfLdCsWuGoPaEhJkNq";
    routes = issueRoutes({ description: `Pasted ${key} by mistake` });
    const sent = JSON.stringify(await small.call("issue_context", { issue_id: 7, journals: 0 }));
    expect(sent).toContain(`Pasted ${HIDDEN} by mistake`);
  });
});
