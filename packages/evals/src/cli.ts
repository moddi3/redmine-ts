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
import { parseAgentOutput } from "./events.ts";
import { classify, judge } from "./judge.ts";
import { assertHermetic, MODEL, openCodeVersion, runAgent, sandbox } from "./opencode.ts";
import type { Sandbox, ServerSpec } from "./opencode.ts";
import { planRuns } from "./plan.ts";
import { admin, clearRun, scaffold, seeder, snapshot } from "./redmine.ts";
import type { Admin, Scaffold } from "./redmine.ts";
import { formatRunsToRead, formatSummary, groupKey, parseRecords, summarize } from "./results.ts";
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

interface Setup {
  redmine: string;
  harnessSha: string;
  opencodeVersion: string;
}

interface Context extends Setup {
  arm: string;
  sha: string;
  serverSha: string;
  spec: ServerSpec;
  rm: Admin;
  scaffold: Scaffold;
  timeoutMs: number;
}

async function observe(ctx: Context, task: Task, box: Sandbox) {
  const release = await acquireContractLock(contractLockPath(), { log });
  let issues: Array<number> = [];
  try {
    await clearRun(ctx.rm, ctx.scaffold);
    issues = await task.seed(seeder(ctx.rm, ctx.scaffold), ctx.scaffold.people);
    const before = await snapshot(ctx.rm, ctx.scaffold, issues);
    const prompt = task.prompt(issues, ctx.scaffold.people);
    const out = await runAgent(values.opencode, box, prompt, ctx.timeoutMs);
    const after = await snapshot(ctx.rm, ctx.scaffold, issues);
    await clearRun(ctx.rm, ctx.scaffold, issues);
    return { issues, before, out, after };
  } catch (error) {
    await clearRun(ctx.rm, ctx.scaffold, issues).catch((error_: unknown) => {
      log(`cleanup after a failed run failed too: ${String(error_)}`);
    });
    throw error;
  } finally {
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
      opencodeVersion: ctx.opencodeVersion,
      codemode: ctx.spec.codemode,
      task: task.id,
      run,
      outcome: classify(trace, mcp, out.timedOut),
      ...judge(task, ctx.scaffold.people, evidence),
      modelCalls: trace.modelCalls,
      mcpCalls: mcp.calls.map((call) => call.name),
      toolsListed: mcp.toolsListed,
      listingBytes: mcp.listingBytes,
      tokens: trace.tokens,
      wallMs: out.ms,
      timedOut: out.timedOut,
      errors: trace.errors.slice(0, 20),
      ...(trace.retryAfterMs === undefined ? {} : { retryAfterMs: trace.retryAfterMs }),
      model: MODEL,
      at: new Date().toISOString(),
      people: ctx.scaffold.people,
      ...evidence,
    };
  } finally {
    await box.remove();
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
  const setup: Setup = {
    redmine: values.server,
    harnessSha: commitOf(root, "packages/evals/src"),
    opencodeVersion: openCodeVersion(values.opencode),
  };
  const contexts: Array<Context> = chosen.map((arm) => ({
    ...setup,
    arm: arm.name,
    sha: git(arm.checkout, "rev-parse", "HEAD"),
    serverSha: commitOf(arm.checkout, ...serverPackages),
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
  const done = new Set(
    readRecords(values.results)
      .filter((r) => r.outcome === "graded")
      .map((r) => `${groupKey(r)}#${r.run}`),
  );
  for (const ctx of contexts) {
    log(
      `arm ${ctx.arm}: server ${ctx.serverSha}, checkout ${ctx.sha}, harness ${ctx.harnessSha}, OpenCode ${ctx.opencodeVersion}, Redmine ${ctx.redmine}, Code Mode ${ctx.spec.codemode ? "on" : "off"}, ${runs} runs per task`,
    );
  }

  const byId = new Map(selectedTasks().map((task) => [task.id, task]));
  const keyOf = (ctx: Context, task: string) =>
    groupKey({ ...ctx, codemode: ctx.spec.codemode, task });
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
      "usage: vp run evals -- [run|summary|regrade|doctor] [--arm name --checkout dir]... [--codemode on|off] [--runs n] [--tasks a,b]",
    );
    process.exitCode = 2;
}
