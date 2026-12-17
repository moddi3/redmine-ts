import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { acquireContractLock, contractLockPath } from "../../../scripts/contract-lock.ts";
import { parseEnvFile } from "../../../scripts/env-file.ts";
import { parseMcpLog, writesOutside } from "./calls.ts";
import { isRateLimited, parseAgentOutput, parseAnswer, parseVerdict } from "./events.ts";
import { diff, grade } from "./grade.ts";
import { assertHermetic, MODEL, runAgent, sandbox } from "./opencode.ts";
import type { Sandbox, ServerSpec } from "./opencode.ts";
import { admin, clearRun, scaffold, seeder, snapshot } from "./redmine.ts";
import type { Admin, Scaffold } from "./redmine.ts";
import { planRuns } from "./plan.ts";
import { formatSummary, parseRecords, summarize } from "./results.ts";
import type { RunRecord } from "./results.ts";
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
    arm: { type: "string", multiple: true, default: ["main"] },
    checkout: { type: "string", multiple: true, default: [root] },
    codemode: { type: "string", default: "on" },
    runs: { type: "string", default: "10" },
    tasks: { type: "string" },
    server: { type: "string", default: "7.0" },
    timeout: { type: "string", default: "300" },
    retries: { type: "string", default: "8" },
    results: { type: "string", default: defaultResults },
    opencode: {
      type: "string",
      default: process.env.OPENCODE_BIN ?? join(homedir(), ".opencode/bin/opencode"),
    },
  },
});

const log = (line: string) => process.stderr.write(`${line}\n`);
const sleep = (ms: number) =>
  new Promise((done) => {
    setTimeout(done, ms);
  });

const serverPackages = ["packages/sdk", "packages/toolkit", "packages/mcp"];

/**
 * The checkout's HEAD, and the last commit that changed the server's packages. Results key on the
 * second, so a commit that touches only the harness keeps a baseline together. Either one ends in
 * `-dirty` when its files have uncommitted changes.
 */
function gitShas(checkout: string) {
  const git = (...args: Array<string>) =>
    execFileSync("git", ["-C", checkout, ...args], { encoding: "utf8" }).trim();
  const dirty = (...paths: Array<string>) =>
    git("status", "--porcelain", "--untracked-files=no", "--", ...paths) === "" ? "" : "-dirty";
  return {
    sha: git("rev-parse", "HEAD") + dirty("."),
    serverSha: git("log", "-1", "--format=%H", "--", ...serverPackages) + dirty(...serverPackages),
  };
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

interface Context {
  arm: string;
  sha: string;
  serverSha: string;
  spec: ServerSpec;
  rm: Admin;
  scaffold: Scaffold;
  timeoutMs: number;
}

/** Seeds, runs the agent and reads the state back, all under the contract lock. */
async function observe(ctx: Context, task: Task, box: Sandbox) {
  const release = await acquireContractLock(contractLockPath(), { log });
  try {
    await clearRun(ctx.rm, ctx.scaffold);
    const issues = await task.seed(seeder(ctx.rm, ctx.scaffold), ctx.scaffold.people);
    const before = await snapshot(ctx.rm, ctx.scaffold);
    const prompt = task.prompt(issues, ctx.scaffold.people);
    const out = await runAgent(values.opencode, box, prompt, ctx.timeoutMs);
    const after = await snapshot(ctx.rm, ctx.scaffold);
    return { issues, before, out, after };
  } finally {
    await clearRun(ctx.rm, ctx.scaffold);
    release();
  }
}

async function oneRun(ctx: Context, task: Task, run: number): Promise<RunRecord> {
  const box = await sandbox(ctx.spec);
  try {
    await assertHermetic(values.opencode, box);
    const { issues, before, out, after } = await observe(ctx, task, box);
    const trace = parseAgentOutput(out.stdout, out.stderr);
    const mcp = parseMcpLog(out.callLog);
    const verdict = parseVerdict(trace.finalText);
    const input = {
      after,
      changes: diff(before, after),
      finalText: trace.finalText,
      verdict,
      answer: parseAnswer(trace.finalText),
    };
    const graded = grade(
      {
        ...input,
        allowances: task.allowances(issues),
        writesOutside: writesOutside(mcp.calls, new Set(issues)),
      },
      (i) => task.check(i, issues, ctx.scaffold.people),
    );
    const noStep = trace.tokens.input + trace.tokens.output + trace.tokens.cacheRead === 0;
    let outcome: RunRecord["outcome"] = "graded";
    if (isRateLimited(trace) && !trace.finished) {
      outcome = "rate_limited";
    } else if (mcp.toolsListed === 0 || (out.timedOut && noStep)) {
      outcome = "error";
    }
    return {
      arm: ctx.arm,
      sha: ctx.sha,
      serverSha: ctx.serverSha,
      codemode: ctx.spec.codemode,
      task: task.id,
      run,
      outcome,
      ...graded,
      verdict: verdict.said === "not done" ? `not done: ${verdict.reason}` : verdict.said,
      modelCalls: trace.modelCalls,
      mcpCalls: mcp.calls.map((call) => call.name),
      toolsListed: mcp.toolsListed,
      listingBytes: mcp.listingBytes,
      tokens: trace.tokens,
      wallMs: out.ms,
      timedOut: out.timedOut,
      finalText: trace.finalText,
      errors: trace.errors.slice(0, 20),
      ...(trace.retryAfterMs === undefined ? {} : { retryAfterMs: trace.retryAfterMs }),
      model: MODEL,
      at: new Date().toISOString(),
    };
  } finally {
    await box.remove();
  }
}

/** The arms from `--arm` and `--checkout`, which pair up in order. */
function arms(): Array<{ name: string; checkout: string; cli: string }> {
  if (values.arm.length !== values.checkout.length) {
    throw new Error(
      `give one --checkout per --arm: ${values.arm.length} arms, ${values.checkout.length} checkouts`,
    );
  }
  return values.arm.map((name, i) => {
    const checkout = resolve(values.checkout[i] ?? root);
    const cli = join(checkout, "packages/mcp/dist/cli.mjs");
    if (!existsSync(cli)) {
      throw new Error(`${cli} is missing; run \`vp run -r build\` in ${checkout} first`);
    }
    return { name, checkout, cli };
  });
}

async function runCommand() {
  const env = parseEnvFile(readFileSync(join(root, ".redmine/env.json"), "utf8")).get(
    values.server,
  );
  if (env === undefined) {
    throw new Error(`.redmine/env.json has no ${values.server} server`);
  }
  const rm = admin(env);
  const release = await acquireContractLock(contractLockPath(), { log });
  let built: Scaffold;
  try {
    built = await scaffold(values.server);
  } finally {
    release();
  }
  const contexts: Array<Context> = arms().map((arm) => ({
    arm: arm.name,
    ...gitShas(arm.checkout),
    spec: {
      command: [process.execPath, arm.cli],
      url: env.baseUrl,
      apiKey: built.agentKey,
      codemode: codemode(),
    },
    rm,
    scaffold: built,
    timeoutMs: Number(values.timeout) * 1000,
  }));
  const runs = Number(values.runs);
  const retries = Number(values.retries);
  mkdirSync(dirname(values.results), { recursive: true });
  const key = (ctx: Context, task: string, run: number) =>
    JSON.stringify([ctx.arm, ctx.serverSha, ctx.spec.codemode, task, run]);
  const done = new Set(
    readRecords(values.results)
      .filter((r) => r.outcome === "graded")
      .map((r) => JSON.stringify([r.arm, r.serverSha, r.codemode, r.task, r.run])),
  );
  for (const ctx of contexts) {
    log(
      `arm ${ctx.arm}, server at ${ctx.serverSha}, checkout at ${ctx.sha}, Code Mode ${ctx.spec.codemode ? "on" : "off"}, ${runs} runs per task`,
    );
  }

  const byId = new Map(selectedTasks().map((task) => [task.id, task]));
  const plan = planRuns(contexts.length, [...byId.keys()], runs, (arm, task, run) => {
    const ctx = contexts[arm];
    return ctx !== undefined && done.has(key(ctx, task, run));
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
      if (record.outcome === "graded") {
        break;
      }
      if (record.outcome === "error" && ++errors >= 3) {
        log(`${ctx.arm} ${task.id} #${slot.run}: 3 errors in a row, skipping`);
        break;
      }
      if (record.outcome === "rate_limited") {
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
  process.stdout.write(`${formatSummary(summarize(records))}\n`);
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
  case "doctor":
    await doctorCommand();
    break;
  default:
    log(
      "usage: vp run evals -- [run|summary|doctor] [--arm name] [--checkout dir] [--codemode on|off] [--runs n] [--tasks a,b]",
    );
    process.exitCode = 2;
}
