import type { Tokens } from "./events.ts";

export interface RunRecord {
  arm: string;
  sha: string;
  serverSha: string;
  codemode: boolean;
  task: string;
  run: number;
  outcome: "graded" | "rate_limited" | "error";
  pass: boolean;
  falseSuccess: boolean;
  unrequested: Array<string>;
  failures: Array<string>;
  verdict: string;
  modelCalls: Array<string>;
  mcpCalls: Array<string>;
  toolsListed: number;
  listingBytes: number;
  tokens: Tokens;
  wallMs: number;
  timedOut: boolean;
  finalText: string;
  errors: Array<string>;
  retryAfterMs?: number;
  model: string;
  at: string;
}

function isRunRecord(value: unknown): value is RunRecord {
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
    return [parsed];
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

export interface SummaryRow {
  arm: string;
  serverSha: string;
  codemode: boolean;
  task: string;
  n: number;
  passes: number;
  interval: [number, number];
  falseSuccesses: number;
  unrequested: number;
  rateLimited: number;
  medianMcpCalls: number;
  medianModelCalls: number;
  medianTokens: number;
  medianWallMs: number;
}

export function summarize(records: Array<RunRecord>): Array<SummaryRow> {
  const groups = new Map<string, Array<RunRecord>>();
  for (const record of records) {
    const key = JSON.stringify([record.arm, record.serverSha, record.codemode, record.task]);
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
      codemode: first.codemode,
      task: first.task,
      n: graded.length,
      passes,
      interval: wilson(passes, graded.length),
      falseSuccesses: graded.filter((r) => r.falseSuccess).length,
      unrequested: graded.filter((r) => r.unrequested.length > 0).length,
      rateLimited: group.filter((r) => r.outcome === "rate_limited").length,
      medianMcpCalls: median(graded.map((r) => r.mcpCalls.length)),
      medianModelCalls: median(graded.map((r) => r.modelCalls.length)),
      medianTokens: median(graded.map((r) => totalTokens(r.tokens))),
      medianWallMs: median(graded.map((r) => r.wallMs)),
    };
  });
}

const percent = (x: number): string => `${Math.round(x * 100)}%`;

export function formatSummary(rows: Array<SummaryRow>): string {
  const header = [
    "Arm",
    "Code Mode",
    "Task",
    "Pass",
    "Rate (95% CI)",
    "False success",
    "Unrequested writes",
    "MCP calls",
    "Model calls",
    "Tokens",
    "Wall s",
    "Rate-limited",
  ];
  const lines = rows.map((r) => [
    `${r.arm} ${r.serverSha.slice(0, 8)}`,
    r.codemode ? "on" : "off",
    r.task,
    `${r.passes}/${r.n}`,
    `${percent(r.passes / Math.max(r.n, 1))} (${percent(r.interval[0])}–${percent(r.interval[1])})`,
    String(r.falseSuccesses),
    String(r.unrequested),
    String(r.medianMcpCalls),
    String(r.medianModelCalls),
    String(Math.round(r.medianTokens)),
    (r.medianWallMs / 1000).toFixed(0),
    String(r.rateLimited),
  ]);
  return [header, header.map(() => "---"), ...lines]
    .map((cells) => `| ${cells.join(" | ")} |`)
    .join("\n");
}
