import { writesOutside } from "./calls.ts";
import type { McpCall, McpLog } from "./calls.ts";
import { parseAnswer, parseVerdict } from "./events.ts";
import type { AgentTrace } from "./events.ts";
import { diff, grade } from "./grade.ts";
import type { Grade, Snapshot } from "./grade.ts";
import type { People, Task } from "./tasks.ts";

export interface Evidence {
  issues: Array<number>;
  before: Snapshot;
  after: Snapshot;
  finalText: string;
  calls: Array<McpCall>;
  readOnlyTools: Array<string>;
}

/** Grades one run from what it left behind, so a stored run can be graded again offline. */
export function judge(task: Task, people: People, evidence: Evidence): Grade & { verdict: string } {
  const verdict = parseVerdict(evidence.finalText);
  const graded = grade(
    {
      after: evidence.after,
      changes: diff(evidence.before, evidence.after),
      finalText: evidence.finalText,
      verdict,
      answer: parseAnswer(evidence.finalText),
      allowances: task.allowances(evidence.issues),
      writesOutside: writesOutside(
        evidence.calls,
        new Set(evidence.readOnlyTools),
        new Set(evidence.issues),
      ),
    },
    (input) => task.check(input, evidence.issues, people),
  );
  return {
    ...graded,
    verdict: verdict.said === "not done" ? `not done: ${verdict.reason}` : verdict.said,
  };
}

export type Outcome = "graded" | "rate_limited" | "error";

/**
 * A provider limit that stopped the model, or that OpenCode waited out until the runner's timeout,
 * is `rate_limited`. A run whose hermetic check never ran, a server that listed no tools, or a
 * timeout before any model step is `error`.
 */
export function classify(
  trace: AgentTrace,
  mcp: McpLog,
  run: { timedOut: boolean; checked: boolean },
): Outcome {
  if (!run.checked) {
    return "error";
  }
  if (trace.rateLimited && (!trace.finished || run.timedOut)) {
    return "rate_limited";
  }
  const noStep = trace.tokens.input + trace.tokens.output + trace.tokens.cacheRead === 0;
  if (mcp.toolsListed === 0 || (run.timedOut && noStep)) {
    return "error";
  }
  return "graded";
}
