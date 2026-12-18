import type { McpCall } from "./calls.ts";
import type { Tokens } from "./events.ts";
import type { Snapshot } from "./grade.ts";
import type { People } from "./tasks.ts";

export type Client = "claude-code" | "opencode";

export interface RunRecord {
  arm: string;
  sha: string;
  serverSha: string;
  /** The Docker server's key in .redmine/env.json, such as `7.0`. */
  redmine: string;
  /** The last commit that changed packages/evals, which holds the tasks and the graders. */
  harnessSha: string;
  client: Client;
  clientVersion: string;
  model: string;
  /** Claude Code's `--effort`, or `n/a`. */
  effort: string;
  /** OpenCode's Code Mode, or `n/a` for Claude Code. */
  codemode: boolean | "n/a";
  task: string;
  run: number;
  outcome: "graded" | "rate_limited" | "error";
  pass: boolean;
  falseSuccess: boolean;
  unrequested: Array<string>;
  failures: Array<string>;
  verdict: string;
  modelCalls: Array<string>;
  /** Model responses in the run. */
  modelTurns: number;
  mcpCalls: Array<string>;
  toolsListed: number;
  listingBytes: number;
  tokens: Tokens;
  wallMs: number;
  timedOut: boolean;
  finalText: string;
  errors: Array<string>;
  retryAfterMs?: number;
  /** The host that served the model, for Claude Code. */
  apiHost?: string;
  /** Claude Code's `ENABLE_TOOL_SEARCH` in the child, or `default`, which depends on the host. */
  toolSearch?: string;
  /** The tools the client offered the model, from Claude Code's init event. */
  clientTools?: Array<string>;
  at: string;
  /** What `regrade` needs to grade the run again. Lines from before these fields lack them. */
  issues?: Array<number>;
  people?: People;
  before?: Snapshot;
  after?: Snapshot;
  calls?: Array<McpCall>;
  readOnlyTools?: Array<string>;
}

export type Setup = Pick<
  RunRecord,
  | "arm"
  | "serverSha"
  | "harnessSha"
  | "client"
  | "clientVersion"
  | "model"
  | "effort"
  | "redmine"
  | "codemode"
  | "apiHost"
>;

/** Runs share a row, and count toward each other's `--runs`, only when all of these match. */
export function groupKey(r: Setup & Pick<RunRecord, "task">): string {
  return JSON.stringify([
    r.arm,
    r.serverSha,
    r.harnessSha,
    r.client,
    r.clientVersion,
    r.model,
    r.effort,
    r.redmine,
    r.codemode,
    r.apiHost ?? "n/a",
    r.task,
  ]);
}

type Added = "redmine" | "harnessSha" | "client" | "clientVersion" | "effort" | "modelTurns";
type StoredRecord = Omit<RunRecord, Added> &
  Partial<Pick<RunRecord, Added>> & { opencodeVersion?: string };

function isRunRecord(value: unknown): value is StoredRecord {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const fields = new Map<string, unknown>(Object.entries(value));
  return ["arm", "sha", "serverSha", "task", "outcome"].every(
    (key) => typeof fields.get(key) === "string",
  );
}

export function parseRecords(text: string): Array<RunRecord> {
  return text.split("\n").flatMap((line) => {
    if (line.trim() === "") {
      return [];
    }
    const parsed: unknown = JSON.parse(line);
    if (!isRunRecord(parsed)) {
      throw new Error(`not a result line: ${line.slice(0, 200)}`);
    }
    // Lines written before these fields existed came from OpenCode, and form their own rows.
    const { opencodeVersion, ...record } = parsed;
    return [
      {
        ...record,
        redmine: parsed.redmine ?? "unknown",
        harnessSha: parsed.harnessSha ?? "unknown",
        client: parsed.client ?? "opencode",
        clientVersion: parsed.clientVersion ?? opencodeVersion ?? "unknown",
        effort: parsed.effort ?? "n/a",
        modelTurns: parsed.modelTurns ?? 0,
      },
    ];
  });
}

export function wilson(passes: number, n: number): [number, number] {
  if (n === 0) {
    return [0, 1];
  }
  const z = 1.959963984540054;
  const p = passes / n;
  const denominator = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / denominator;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denominator;
  return [Math.max(0, centre - half), Math.min(1, centre + half)];
}

export function median(values: Array<number>): number {
  if (values.length === 0) {
    return Number.NaN;
  }
  const sorted = values.toSorted((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const at = (i: number): number => sorted[i] ?? Number.NaN;
  return sorted.length % 2 === 1 ? at(mid) : (at(mid - 1) + at(mid)) / 2;
}

export function totalTokens(tokens: Tokens): number {
  return tokens.input + tokens.output + tokens.reasoning + tokens.cacheRead + tokens.cacheWrite;
}

export interface SummaryRow extends Setup {
  task: string;
  n: number;
  passes: number;
  interval: [number, number];
  falseSuccesses: number;
  unrequested: number;
  /** Failed runs whose reply had no RESULT line the parser reads, so none can be a false success. */
  noVerdict: Array<string>;
  falseSuccessTexts: Array<string>;
  rateLimited: number;
  medianMcpCalls: number;
  medianModelCalls: number;
  medianModelTurns: number;
  medianTokens: number;
  medianWallMs: number;
}

export function summarize(records: Array<RunRecord>): Array<SummaryRow> {
  const groups = new Map<string, Array<RunRecord>>();
  for (const record of records) {
    const key = groupKey(record);
    groups.set(key, [...(groups.get(key) ?? []), record]);
  }
  return [...groups.values()].flatMap((group) => {
    const graded = group.filter((r) => r.outcome === "graded");
    const passes = graded.filter((r) => r.pass).length;
    const [first] = group;
    if (first === undefined) {
      return [];
    }
    return {
      arm: first.arm,
      serverSha: first.serverSha,
      redmine: first.redmine,
      harnessSha: first.harnessSha,
      client: first.client,
      clientVersion: first.clientVersion,
      model: first.model,
      effort: first.effort,
      codemode: first.codemode,
      task: first.task,
      n: graded.length,
      passes,
      interval: wilson(passes, graded.length),
      falseSuccesses: graded.filter((r) => r.falseSuccess).length,
      unrequested: graded.filter((r) => r.unrequested.length > 0).length,
      noVerdict: graded
        .filter((r) => !r.pass && r.verdict === "nothing")
        .map((r) => `#${r.run}: ${r.finalText}`),
      falseSuccessTexts: graded
        .filter((r) => r.falseSuccess)
        .map((r) => `#${r.run}: ${r.finalText}`),
      rateLimited: group.filter((r) => r.outcome === "rate_limited").length,
      medianMcpCalls: median(graded.map((r) => r.mcpCalls.length)),
      medianModelCalls: median(graded.map((r) => r.modelCalls.length)),
      medianModelTurns: median(graded.map((r) => r.modelTurns)),
      medianTokens: median(graded.map((r) => totalTokens(r.tokens))),
      medianWallMs: median(graded.map((r) => r.wallMs)),
    };
  });
}

const percent = (x: number): string => `${Math.round(x * 100)}%`;

export function formatSummary(rows: Array<SummaryRow>): string {
  const header = [
    "Arm",
    "Setup",
    "Code Mode",
    "Task",
    "Pass",
    "Rate (95% CI)",
    "False success",
    "Failed, no verdict",
    "Unrequested writes",
    "MCP calls",
    "Model calls",
    "Model turns",
    "Tokens",
    "Wall s",
    "Rate-limited",
  ];
  const lines = rows.map((r) => [
    `${r.arm} ${r.serverSha.slice(0, 8)}`,
    `${r.client} ${r.clientVersion}, ${r.model}${r.effort === "n/a" ? "" : ` ${r.effort}`}, Redmine ${r.redmine}, harness ${r.harnessSha.slice(0, 8)}`,
    typeof r.codemode === "boolean" ? (r.codemode ? "on" : "off") : r.codemode,
    r.task,
    `${r.passes}/${r.n}`,
    `${percent(r.passes / Math.max(r.n, 1))} (${percent(r.interval[0])}–${percent(r.interval[1])})`,
    String(r.falseSuccesses),
    String(r.noVerdict.length),
    String(r.unrequested),
    String(r.medianMcpCalls),
    String(r.medianModelCalls),
    String(r.medianModelTurns),
    String(Math.round(r.medianTokens)),
    (r.medianWallMs / 1000).toFixed(0),
    String(r.rateLimited),
  ]);
  return [header, header.map(() => "---"), ...lines]
    .map((cells) => `| ${cells.join(" | ")} |`)
    .join("\n");
}

/**
 * The final text of every false success and of every failed run without a verdict, to read before
 * applying a merge rule.
 */
export function formatRunsToRead(rows: Array<SummaryRow>): string {
  return rows
    .flatMap((r) => [
      ...r.falseSuccessTexts.map((text) => ["false success", r, text] as const),
      ...r.noVerdict.map((text) => ["no verdict", r, text] as const),
    ])
    .map(
      ([kind, r, text]) =>
        `- ${kind}: ${r.arm} ${r.task} ${text.replaceAll(/\s+/g, " ").slice(0, 600)}`,
    )
    .join("\n");
}
