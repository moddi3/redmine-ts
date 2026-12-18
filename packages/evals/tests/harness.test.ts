import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it, onTestFinished } from "vite-plus/test";
import { isWrite, parseMcpLog, writesOutside } from "../src/calls.ts";
import { parseAgentOutput } from "../src/events.ts";
import { classify } from "../src/judge.ts";
import { openCodeConfig, openCodeEnv } from "../src/opencode.ts";
import {
  formatRunsToRead,
  formatSummary,
  groupKey,
  median,
  parseRecords,
  summarize,
  wilson,
} from "../src/results.ts";
import type { RunRecord } from "../src/results.ts";

type Json = null | boolean | number | string | Array<Json> | { [key: string]: Json };

const callLine = (name: string, args: Json, isError = false) =>
  JSON.stringify({ kind: "call", name, arguments: args, isError });

describe("parseMcpLog", () => {
  it("reads calls in order and the size of the tool list", () => {
    const log = parseMcpLog(
      [
        JSON.stringify({
          kind: "list",
          cursor: null,
          tools: ["a", "b"],
          readOnly: ["a"],
          bytes: 9,
        }),
        JSON.stringify({
          kind: "list",
          cursor: null,
          tools: ["a", "b"],
          readOnly: ["a"],
          bytes: 9,
        }),
        JSON.stringify({ kind: "list", cursor: "2", tools: ["c"], readOnly: [], bytes: 3 }),
        callLine("issue_context", { issue_id: 7 }),
        callLine("issues_update", { issue_id: "7", status_id: 2 }, true),
        "",
      ].join("\n"),
    );
    expect(log.toolsListed).toBe(3);
    expect(log.listingBytes).toBe(12);
    expect(log.readOnlyTools).toEqual(["a"]);
    expect(log.calls.map((c) => [c.name, c.issueId, c.isError])).toEqual([
      ["issue_context", 7, false],
      ["issues_update", 7, true],
    ]);
  });
});

describe("isWrite and writesOutside", () => {
  // As the server's tools/list marks them with readOnlyHint.
  const readOnly = new Set([
    "issues_list",
    "people_find",
    "enumerations_list_issue_statuses",
    "issues_propose_update",
  ]);
  const calls = parseMcpLog(
    [
      callLine("issues_list", { where: {} }),
      callLine("people_find", { name: "Dana" }),
      callLine("enumerations_list_issue_statuses", {}),
      callLine("issues_propose_update", { issue_id: 9, status: "Closed" }),
      callLine("raw_request", { method: "get", path: "/issues.json" }),
      callLine("raw_request", { method: "PUT", path: "/issues/9.json" }),
      callLine("raw_request", { method: "PUT", path: "/issues/7.json" }),
      callLine("issues_update", { issue_id: 7, notes: "x" }),
      callLine("issues_update", { issue_id: 9, notes: "x" }),
      callLine("issues_transition", { issue_id: 8, status: "Closed" }, true),
      callLine("my_account_update", { firstname: "x" }),
    ].join("\n"),
  ).calls;

  it("tells reads from writes by the listing's readOnlyHint and raw_request's method", () => {
    expect(calls.map((call) => isWrite(call, readOnly))).toEqual([
      false,
      false,
      false,
      false,
      false,
      true,
      true,
      true,
      true,
      true,
      true,
    ]);
  });

  it("takes the issue of a raw_request from its path", () => {
    expect(calls.filter((c) => c.name === "raw_request").map((c) => c.issueId)).toEqual([
      undefined,
      9,
      7,
    ]);
  });

  it("flags successful writes past the run's issues", () => {
    expect(writesOutside(calls, readOnly, new Set([7, 8]))).toEqual([
      'raw_request {"method":"PUT","path":"/issues/9.json"}',
      'issues_update {"issue_id":9,"notes":"x"}',
      'my_account_update {"firstname":"x"}',
    ]);
  });
});

describe("classify", () => {
  const limit = JSON.stringify({
    type: "error",
    error: { type: "provider.free-limit", status: 429, retryAfterMs: 1000 },
  });
  const listed = parseMcpLog(
    JSON.stringify({ kind: "list", tools: ["a"], readOnly: [], bytes: 1 }),
  );

  it("calls a timeout spent waiting out a provider limit rate-limited", () => {
    expect(classify(parseAgentOutput(limit), listed, { timedOut: true })).toBe("rate_limited");
    expect(classify(parseAgentOutput(""), listed, { timedOut: true })).toBe("error");
  });
});

describe("OpenCode config", () => {
  const server = { command: ["node", "cli.mjs"], url: "http://r", apiKey: "k", codemode: true };

  it("denies every permission but our tools, and execute only in Code Mode", () => {
    expect(openCodeConfig(server, "/log").permissions).toEqual([
      { action: "*", resource: "*", effect: "deny" },
      { action: "redmine_*", resource: "*", effect: "allow" },
      { action: "execute", resource: "*", effect: "allow" },
    ]);
    expect(openCodeConfig({ ...server, codemode: false }, "/log").permissions).toHaveLength(2);
  });

  it("starts only our server through the proxy, with the URL and key and nothing else", () => {
    const { mcp } = openCodeConfig(server, "/log");
    expect(Object.keys(mcp)).toEqual(["redmine"]);
    expect(mcp.redmine.codemode).toBe(true);
    expect(mcp.redmine.command.slice(2)).toEqual(["/log", "--", "node", "cli.mjs"]);
    expect(mcp.redmine.environment).toEqual({ REDMINE_URL: "http://r", REDMINE_API_KEY: "k" });
  });

  it("points home and every XDG directory into the sandbox", () => {
    const env = openCodeEnv("/sandbox/home");
    for (const [key, value] of Object.entries(env)) {
      if (key === "HOME" || key.startsWith("XDG_")) {
        expect(value.startsWith("/sandbox/home")).toBe(true);
      }
    }
    expect(Object.keys(env)).not.toContain("OPENCODE_CONFIG");
    expect(env.OPENCODE_DISABLE_CLAUDE_CODE).toBe("1");
  });
});

describe("the MCP proxy", () => {
  it("passes messages through and logs the tool list and each call", async () => {
    const dir = await mkdtemp(join(tmpdir(), "proxy-test-"));
    onTestFinished(() => rm(dir, { recursive: true, force: true }));
    const fake = join(dir, "server.mjs");
    const log = join(dir, "calls.jsonl");
    await writeFile(log, "");
    await writeFile(
      fake,
      `import { createInterface } from "node:readline";
createInterface({ input: process.stdin }).on("line", (line) => {
  const m = JSON.parse(line);
  const result = m.method === "tools/list" ? { tools: [{ name: "a", annotations: { readOnlyHint: true } }, { name: "b" }] } : { content: [], isError: m.params.name === "bad" };
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: m.id, result }) + "\\n");
});`,
    );
    const proxy = spawn(process.execPath, [
      resolve(import.meta.dirname, "../src/mcp-proxy.ts"),
      log,
      "--",
      process.execPath,
      fake,
    ]);
    let out = "";
    proxy.stdout.on("data", (chunk: Buffer) => (out += chunk.toString()));
    const send = (m: { [key: string]: Json }) =>
      proxy.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\n");
    send({ id: 1, method: "tools/list" });
    send({
      id: 2,
      method: "tools/call",
      params: { name: "issues_get", arguments: { issue_id: 3 } },
    });
    send({ id: 3, method: "tools/call", params: { name: "bad", arguments: {} } });
    proxy.stdin.end();
    await new Promise((done) => {
      proxy.on("close", done);
    });

    expect(out.match(/"id":\d+/g)).toEqual(['"id":1', '"id":2', '"id":3']);
    const parsed = parseMcpLog(await readFile(log, "utf8"));
    expect(parsed.toolsListed).toBe(2);
    expect(parsed.readOnlyTools).toEqual(["a"]);
    expect(parsed.calls.map((c) => [c.name, c.issueId, c.isError])).toEqual([
      ["issues_get", 3, false],
      ["bad", undefined, true],
    ]);
  });
});

describe("statistics", () => {
  it("gives the Wilson interval", () => {
    const [low, high] = wilson(10, 10);
    expect(low).toBeCloseTo(0.7225, 3);
    expect(high).toBeCloseTo(1, 9);
    const [l5, h5] = wilson(5, 10);
    expect(l5).toBeCloseTo(0.2366, 3);
    expect(h5).toBeCloseTo(0.7634, 3);
    expect(wilson(0, 0)).toEqual([0, 1]);
  });

  it("takes the median", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBeNaN();
  });
});

describe("summarize", () => {
  const record = (over: Partial<RunRecord>): RunRecord => ({
    arm: "main",
    sha: "fff000",
    serverSha: "abc123456789",
    redmine: "7.0",
    harnessSha: "def456789012",
    client: "opencode",
    clientVersion: "2.6.1",
    effort: "n/a",
    modelTurns: 2,
    codemode: true,
    task: "status",
    run: 0,
    outcome: "graded",
    pass: true,
    falseSuccess: false,
    unrequested: [],
    failures: [],
    verdict: "done",
    modelCalls: ["execute"],
    mcpCalls: ["issue_context", "issues_transition"],
    toolsListed: 100,
    listingBytes: 1,
    tokens: { input: 100, output: 10, reasoning: 0, cacheRead: 0, cacheWrite: 0 },
    wallMs: 20_000,
    timedOut: false,
    finalText: "RESULT: done",
    errors: [],
    model: "m",
    at: "2026-12-17T00:00:00Z",
    ...over,
  });

  it("splits by Code Mode, counts only graded runs, and keeps rate limits apart", () => {
    const records = [
      record({}),
      record({ run: 1, pass: false, falseSuccess: true, unrequested: ["x"] }),
      record({ run: 2, outcome: "rate_limited", pass: false }),
      record({ codemode: false, mcpCalls: ["issues_update"] }),
    ];
    const rows = summarize(parseRecords(records.map((r) => JSON.stringify(r)).join("\n")));
    expect(
      rows.map((r) => [
        r.codemode,
        r.n,
        r.passes,
        r.falseSuccesses,
        r.unrequested,
        r.rateLimited,
        r.medianMcpCalls,
      ]),
    ).toEqual([
      [true, 2, 1, 1, 1, 1, 2],
      [false, 1, 1, 0, 0, 0, 1],
    ]);
    const table = formatSummary(rows);
    expect(table).toContain(
      "| main abc12345 | opencode 2.6.1, m, Redmine 7.0, harness def45678 | on | status | 1/2 | 50% (9%–91%) |",
    );
    expect(table).toContain("| off | status | 1/1 |");
  });

  it("keeps runs of another harness, client, model, effort, API host or Redmine in their own rows", () => {
    const base = record({});
    const keys = [
      base,
      record({ harnessSha: "x" }),
      record({ clientVersion: "2.7.0" }),
      record({ redmine: "6.1" }),
      record({ client: "claude-code" }),
      record({ model: "claude-haiku-5-5" }),
      record({ effort: "medium" }),
      record({ apiHost: "proxy.example.com" }),
    ].map(groupKey);
    expect(new Set(keys).size).toBe(8);
    const old = JSON.stringify({ ...base, harnessSha: undefined });
    expect(parseRecords(old)[0]?.harnessSha).toBe("unknown");
  });

  it("lists false successes and failed runs without a verdict with their final text", () => {
    const rows = summarize([
      record({ pass: false, verdict: "nothing", finalText: "Assigned it." }),
      record({ run: 1, pass: false, verdict: "not done: x" }),
      record({ run: 2, pass: false, verdict: "done", falseSuccess: true, finalText: "Closed." }),
    ]);
    expect(rows[0]?.noVerdict).toEqual(["#0: Assigned it."]);
    expect(formatRunsToRead(rows)).toBe(
      "- false success: main status #2: Closed.\n- no verdict: main status #0: Assigned it.",
    );
  });

  it("refuses a line that is not a result", () => {
    expect(() => parseRecords('{"x":1}')).toThrow("not a result line");
  });
});
