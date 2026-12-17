import { execFileSync } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { acquireContractLock, contractLockPath } from "../../../scripts/contract-lock.ts";
import { parseEnvFile } from "../../../scripts/env-file.ts";
import { parseMcpLog, writesOutside } from "./calls.ts";
import {
  apiHost,
  CLAUDE_CODE_MODEL,
  claudeCodeSandbox,
  claudeCodeVersion,
  describeInit,
  parseClaudeCodeOutput,
  runClaudeCode,
} from "./claude-code.ts";
import type { Exit } from "./child.ts";
import { parseAgentOutput } from "./events.ts";
import type { AgentTrace } from "./events.ts";
import { classify, judge } from "./judge.ts";
import { assertHermetic, MODEL, openCodeVersion, runAgent, sandbox } from "./opencode.ts";
import type { ServerSpec } from "./opencode.ts";
import { planRuns } from "./plan.ts";
import { admin, clearRun, scaffold, seeder, snapshot } from "./redmine.ts";
import type { Admin, Scaffold } from "./redmine.ts";
import { formatRunsToRead, formatSummary, groupKey, parseRecords, summarize } from "./results.ts";
import type { Client, RunRecord, Setup } from "./results.ts";
import { tasks } from "./tasks.ts";
import type { Task } from "./tasks.ts";

const root = resolve(import.meta.dirname, "../../..");
const defaultResults = resolve(import.meta.dirname, "../results/results.jsonl");

// `vp run evals -- --runs 5` passes the `--` through.
const argv = process.argv.slice(2);
const { positionals, values } = parseArgs({
  args: argv[0] === "--" ? argv.slice(1) : argv,
  allowPositionals: true,
  options: {
    client: { type: "string", default: "claude-code" },
    model: { type: "string" },
    effort: { type: "string", default: "low" },
    arm: { type: "string", multiple: true },
    checkout: { type: "string", multiple: true },
    codemode: { type: "string", default: "on" },
    runs: { type: "string", default: "10" },
    tasks: { type: "string" },
    server: { type: "string", default: "7.0" },
    timeout: { type: "string", default: "300" },
    retries: { type: "string", default: "8" },
    results: { type: "string", default: defaultResults },
    out: { type: "string" },
    opencode: {
      type: "string",
      default: process.env.OPENCODE_BIN ?? join(homedir(), ".opencode/bin/opencode"),
    },
    claude: {
      type: "string",
      default: process.env.CLAUDE_BIN ?? join(homedir(), ".local/bin/claude"),
    },
  },
});

const log = (line: string) => process.stderr.write(`${line}\n`);
const sleep = (ms: number) =>
  new Promise((done) => {
    setTimeout(done, ms);
  });

const serverPackages = ["packages/sdk", "packages/toolkit", "packages/mcp"];

function git(checkout: string, ...args: Array<string>): string {
  return execFileSync("git", ["-C", checkout, ...args], { encoding: "utf8" }).trim();
}

/** The last commit that changed `paths`, with `-dirty` when they hold uncommitted or untracked files. */
function commitOf(checkout: string, ...paths: Array<string>): string {
  const status = git(checkout, "status", "--porcelain", "--untracked-files=all", "--", ...paths);
  const dirty = status === "" ? "" : "-dirty";
  return git(checkout, "log", "-1", "--format=%H", "--", ...paths) + dirty;
}

/** Refuses a checkout whose server build is older than its HEAD or than any source file. */
function assertFreshBuild(checkout: string): void {
  const builds = [
    ...serverPackages.map((pkg) => join(checkout, pkg, "dist/index.mjs")),
    join(checkout, "packages/mcp/dist/cli.mjs"),
  ];
  const missing = builds.filter((file) => !existsSync(file));
  if (missing.length > 0) {
    throw new Error(`${missing.join(", ")} missing; run \`vp run -r build\` in ${checkout}`);
  }
  const built = Math.min(...builds.map((file) => statSync(file).mtimeMs));
  const head = Number(git(checkout, "log", "-1", "--format=%ct")) * 1000;
  const sources = git(
    checkout,
    "ls-files",
    "--cached",
    "--others",
    "--exclude-standard",
    "--",
    ...serverPackages.map((pkg) => `${pkg}/src`),
  )
    .split("\n")
    .filter((file) => file !== "" && existsSync(join(checkout, file)));
  const newest = Math.max(head, ...sources.map((file) => statSync(join(checkout, file)).mtimeMs));
  if (built < newest) {
    throw new Error(
      `the build in ${checkout} is older than its HEAD or its sources; run \`vp run --no-cache -r build\` there`,
    );
  }
}

function readRecords(path: string): Array<RunRecord> {
  return existsSync(path) ? parseRecords(readFileSync(path, "utf8")) : [];
}

function selectedTasks(): Array<Task> {
  if (values.tasks === undefined) {
    return tasks;
  }
  const ids = values.tasks.split(",");
  const unknown = ids.filter((id) => !tasks.some((task) => task.id === id));
  if (unknown.length > 0) {
    throw new Error(
      `unknown task(s) ${unknown.join(", ")}; tasks are ${tasks.map((t) => t.id).join(", ")}`,
    );
  }
  return tasks.filter((task) => ids.includes(task.id));
}

function codemode(): boolean {
  if (values.codemode !== "on" && values.codemode !== "off") {
    throw new Error(`--codemode takes on or off, not ${values.codemode}`);
  }
  return values.codemode === "on";
}

function client(): Client {
  if (values.client !== "claude-code" && values.client !== "opencode") {
    throw new Error(`--client takes claude-code or opencode, not ${values.client}`);
  }
  return values.client;
}

/** The client, model, effort and mode that every arm of an invocation shares. */
function clientSetup(): Pick<Setup, "client" | "clientVersion" | "model" | "effort" | "codemode"> {
  if (client() === "opencode") {
    return {
      client: "opencode",
      clientVersion: openCodeVersion(values.opencode),
      model: values.model ?? MODEL,
      effort: "n/a",
      codemode: codemode(),
    };
  }
  if (!["low", "medium", "high", "xhigh", "max"].includes(values.effort)) {
    throw new Error(`--effort takes low, medium, high, xhigh or max, not ${values.effort}`);
  }
  return {
    client: "claude-code",
    clientVersion: claudeCodeVersion(values.claude),
    model: values.model ?? CLAUDE_CODE_MODEL,
    effort: values.effort,
    codemode: "n/a",
  };
}

interface Context extends Setup {
  sha: string;
  server: Omit<ServerSpec, "codemode">;
  rm: Admin;
  scaffold: Scaffold;
  timeoutMs: number;
}

interface AgentRun {
  out: Exit & { callLog: string };
  trace: AgentTrace;
  /** What Claude Code's init event shows that the run loaded. */
  loaded?: { tools: Array<string>; description: string };
}

/** A sandbox for one run of the context's client, checked for hermeticity before the model runs. */
async function prepareAgent(
  ctx: Context,
): Promise<{ run(prompt: string): Promise<AgentRun>; remove(): Promise<void> }> {
  if (ctx.client === "opencode") {
    const box = await sandbox({ ...ctx.server, codemode: ctx.codemode === true });
    await assertHermetic(values.opencode, box);
    return {
      run: async (prompt) => {
        const out = await runAgent(values.opencode, box, prompt, ctx.timeoutMs);
        return { out, trace: parseAgentOutput(out.stdout, out.stderr) };
      },
      remove: () => box.remove(),
    };
  }
  const box = await claudeCodeSandbox(ctx.server);
  return {
    run: async (prompt) => {
      const options = { model: ctx.model, effort: ctx.effort, prompt, timeoutMs: ctx.timeoutMs };
      const out = await runClaudeCode(values.claude, box, options, process.env);
      const trace = parseClaudeCodeOutput(out.stdout, out.stderr);
      const { init } = trace;
      const loaded =
        init === undefined ? undefined : { tools: trace.tools, description: describeInit(init) };
      return { out, trace, ...(loaded === undefined ? {} : { loaded }) };
    },
    remove: () => box.remove(),
  };
}

async function observe(
  ctx: Context,
  task: Task,
  agent: { run(prompt: string): Promise<AgentRun> },
) {
  const release = await acquireContractLock(contractLockPath(), { log });
  let issues: Array<number> = [];
  try {
    await clearRun(ctx.rm, ctx.scaffold);
    issues = await task.seed(seeder(ctx.rm, ctx.scaffold), ctx.scaffold.people);
    const before = await snapshot(ctx.rm, ctx.scaffold, issues);
    const prompt = task.prompt(issues, ctx.scaffold.people);
    const ran = await agent.run(prompt);
    const after = await snapshot(ctx.rm, ctx.scaffold, issues);
    await clearRun(ctx.rm, ctx.scaffold, issues);
    return { issues, before, ran, after };
  } catch (error) {
    await clearRun(ctx.rm, ctx.scaffold, issues).catch((error_: unknown) => {
      log(`cleanup after a failed run failed too: ${String(error_)}`);
    });
    throw error;
  } finally {
    release();
  }
}

const described = new Set<string>();

async function oneRun(ctx: Context, task: Task, run: number): Promise<RunRecord> {
  const agent = await prepareAgent(ctx);
  try {
    const { issues, before, ran, after } = await observe(ctx, task, agent);
    const { out, trace, loaded } = ran;
    if (loaded !== undefined && !described.has(ctx.arm)) {
      log(`${ctx.arm}: hermetic check passed: ${loaded.description}`);
      described.add(ctx.arm);
    }
    const mcp = parseMcpLog(out.callLog);
    // Claude Code prints its init event before it calls the model. Without one, nothing shows
    // what the run loaded, so the run cannot count.
    const unchecked = ctx.client === "claude-code" && loaded === undefined;
    const evidence = {
      issues,
      before,
      after,
      finalText: trace.finalText,
      calls: mcp.calls,
      readOnlyTools: mcp.readOnlyTools,
    };
    return {
      arm: ctx.arm,
      sha: ctx.sha,
      serverSha: ctx.serverSha,
      redmine: ctx.redmine,
      harnessSha: ctx.harnessSha,
      client: ctx.client,
      clientVersion: ctx.clientVersion,
      model: ctx.model,
      effort: ctx.effort,
      codemode: ctx.codemode,
      task: task.id,
      run,
      outcome: unchecked ? "error" : classify(trace, mcp, out.timedOut),
      ...judge(task, ctx.scaffold.people, evidence),
      modelCalls: trace.modelCalls,
      modelTurns: trace.turns,
      mcpCalls: mcp.calls.map((call) => call.name),
      toolsListed: mcp.toolsListed,
      listingBytes: mcp.listingBytes,
      tokens: trace.tokens,
      wallMs: out.ms,
      timedOut: out.timedOut,
      errors: trace.errors.slice(0, 20),
      ...(trace.retryAfterMs === undefined ? {} : { retryAfterMs: trace.retryAfterMs }),
      ...(ctx.client === "claude-code" ? { apiHost: apiHost(process.env) } : {}),
      ...(loaded === undefined ? {} : { clientTools: loaded.tools }),
      at: new Date().toISOString(),
      people: ctx.scaffold.people,
      ...evidence,
    };
  } finally {
    await agent.remove();
  }
}

function arms(): Array<{ name: string; checkout: string; cli: string }> {
  const names = values.arm ?? ["main"];
  const checkouts = values.checkout ?? [];
  if (names.length !== checkouts.length) {
    throw new Error(
      `give one --checkout per --arm: ${names.length} arms, ${checkouts.length} checkouts`,
    );
  }
  return names.map((name, i) => {
    const checkout = resolve(checkouts[i] ?? root);
    assertFreshBuild(checkout);
    return { name, checkout, cli: join(checkout, "packages/mcp/dist/cli.mjs") };
  });
}

async function runCommand() {
  const env = parseEnvFile(readFileSync(join(root, ".redmine/env.json"), "utf8")).get(
    values.server,
  );
  if (env === undefined) {
    throw new Error(`.redmine/env.json has no ${values.server} server`);
  }
  const chosen = arms();
  const rm = admin(env);
  const release = await acquireContractLock(contractLockPath(), { log });
  let built: Scaffold;
  try {
    built = await scaffold(values.server);
  } finally {
    release();
  }
  const shared = {
    ...clientSetup(),
    redmine: values.server,
    harnessSha: commitOf(root, "packages/evals/src"),
  };
  const contexts: Array<Context> = chosen.map((arm) => ({
    ...shared,
    arm: arm.name,
    sha: git(arm.checkout, "rev-parse", "HEAD"),
    serverSha: commitOf(arm.checkout, ...serverPackages),
    server: { command: [process.execPath, arm.cli], url: env.baseUrl, apiKey: built.agentKey },
    rm,
    scaffold: built,
    timeoutMs: Number(values.timeout) * 1000,
  }));
  const runs = Number(values.runs);
  const retries = Number(values.retries);
  mkdirSync(dirname(values.results), { recursive: true });
  const done = new Set(
    readRecords(values.results)
      .filter((r) => r.outcome === "graded")
      .map((r) => `${groupKey(r)}#${r.run}`),
  );
  for (const ctx of contexts) {
    log(
      `arm ${ctx.arm}: server ${ctx.serverSha}, checkout ${ctx.sha}, harness ${ctx.harnessSha}, ${ctx.client} ${ctx.clientVersion}, ${ctx.model}, effort ${ctx.effort}, Code Mode ${String(ctx.codemode)}, Redmine ${ctx.redmine}, ${runs} runs per task`,
    );
  }

  const byId = new Map(selectedTasks().map((task) => [task.id, task]));
  const keyOf = (ctx: Context, task: string) => groupKey({ ...ctx, task });
  const plan = planRuns(contexts.length, [...byId.keys()], runs, (arm, task, run) => {
    const ctx = contexts[arm];
    return ctx !== undefined && done.has(`${keyOf(ctx, task)}#${run}`);
  });
  for (const slot of plan) {
    const ctx = contexts[slot.arm];
    const task = byId.get(slot.task);
    if (ctx === undefined || task === undefined) {
      continue;
    }
    let limited = 0;
    let errors = 0;
    for (;;) {
      const record = await oneRun(ctx, task, slot.run);
      appendFileSync(values.results, JSON.stringify(record) + "\n");
      log(
        `${ctx.arm} ${task.id} #${slot.run}: ${record.outcome === "graded" ? (record.pass ? "pass" : "fail") : record.outcome}` +
          ` (${record.mcpCalls.length} MCP calls, ${(record.wallMs / 1000).toFixed(0)} s)`,
      );
      const outside = writesOutside(
        record.calls ?? [],
        new Set(record.readOnlyTools),
        new Set(record.issues),
      );
      for (const write of outside) {
        log(`  wrote outside the run's issues: ${write.slice(0, 300)}`);
      }
      if (record.outcome === "graded") {
        break;
      }
      if (record.outcome === "error" && ++errors >= 3) {
        log(`${ctx.arm} ${task.id} #${slot.run}: 3 errors in a row, skipping`);
        break;
      }
      if (record.outcome === "rate_limited" && ctx.client === "claude-code") {
        // The account also serves other work, so a limit pauses the eval for at least 15 minutes,
        // and three in a row stop it.
        if (++limited >= 3) {
          throw new Error(
            `rate-limited 3 times in a row on ${ctx.arm} ${task.id} #${slot.run}; stopping`,
          );
        }
        const wait = Math.max(15 * 60_000, (record.retryAfterMs ?? 0) + 30_000);
        log(
          `rate-limited, waiting ${Math.round(wait / 1000)} s until ${new Date(Date.now() + wait).toISOString()}`,
        );
        await sleep(wait);
      } else if (record.outcome === "rate_limited") {
        // The provider names a wait when a usage window runs out, so that wait does not count
        // against --retries. With OpenCode's free tier, a try inside the window moved its end later.
        const named = record.retryAfterMs;
        if (named === undefined && ++limited > retries) {
          throw new Error(
            `rate-limited ${limited} times in a row on ${ctx.arm} ${task.id} #${slot.run}; stopping`,
          );
        }
        const wait =
          named === undefined ? Math.min(60_000 * 2 ** (limited - 1), 15 * 60_000) : named + 30_000;
        log(
          `rate-limited, waiting ${Math.round(wait / 1000)} s until ${new Date(Date.now() + wait).toISOString()}`,
        );
        await sleep(wait);
      }
    }
  }
}

function summaryCommand() {
  const records = readRecords(values.results);
  if (records.length === 0) {
    throw new Error(`no results in ${values.results}`);
  }
  const dates = records.map((r) => r.at).toSorted();
  process.stdout.write(
    `Model ${[...new Set(records.map((r) => r.model))].join(", ")}, runs from ${dates[0]} to ${dates.at(-1)}\n\n`,
  );
  const rows = summarize(records);
  process.stdout.write(`${formatSummary(rows)}\n`);
  const toRead = formatRunsToRead(rows);
  if (toRead !== "") {
    process.stdout.write(`\nFalse successes, and failed runs without a verdict:\n${toRead}\n`);
  }
}

/** Grades every stored run again with the current tasks and graders, into `--out`. */
function regradeCommand() {
  if (values.out === undefined) {
    throw new Error("regrade needs --out <file>");
  }
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const harnessSha = commitOf(root, "packages/evals/src");
  const regraded = readRecords(values.results).map((record) => {
    const task = byId.get(record.task);
    const people = record.people;
    if (
      task === undefined ||
      people === undefined ||
      record.issues === undefined ||
      record.before === undefined ||
      record.after === undefined
    ) {
      return record;
    }
    const evidence = {
      issues: record.issues,
      before: record.before,
      after: record.after,
      finalText: record.finalText,
      calls: record.calls ?? [],
      readOnlyTools: record.readOnlyTools ?? [],
    };
    return { ...record, ...judge(task, people, evidence), harnessSha };
  });
  writeFileSync(values.out, regraded.map((r) => JSON.stringify(r)).join("\n") + "\n");
  log(`regraded ${regraded.length} lines into ${values.out}`);
}

async function doctorCommand() {
  for (const mode of [true, false]) {
    const box = await sandbox({
      command: [process.execPath, join(root, "packages/mcp/dist/cli.mjs")],
      url: "http://127.0.0.1:9",
      apiKey: "doctor",
      codemode: mode,
    });
    try {
      await assertHermetic(values.opencode, box);
      process.stdout.write(
        `Code Mode ${mode ? "on" : "off"}: OpenCode reads config only from ${box.project} and ${box.home}\n`,
      );
      const out = await runAgent(
        values.opencode,
        box,
        "Without calling any tool, list the exact names of every tool you can call directly, comma-separated, and nothing else.",
        Number(values.timeout) * 1000,
      );
      const trace = parseAgentOutput(out.stdout, out.stderr);
      const mcp = parseMcpLog(out.callLog);
      process.stdout.write(
        `  the server listed ${mcp.toolsListed} tools (${mcp.listingBytes} bytes of JSON)\n`,
      );
      process.stdout.write(`  the model reports: ${trace.finalText}\n\n`);
    } finally {
      await box.remove();
    }
  }
}

switch (positionals[0] ?? "run") {
  case "run":
    await runCommand();
    break;
  case "summary":
    summaryCommand();
    break;
  case "regrade":
    regradeCommand();
    break;
  case "doctor":
    await doctorCommand();
    break;
  default:
    log(
      "usage: vp run evals -- [run|summary|regrade|doctor] [--arm name --checkout dir]... [--client claude-code|opencode] [--model m] [--effort low|medium] [--codemode on|off] [--runs n] [--tasks a,b]",
    );
    process.exitCode = 2;
}
