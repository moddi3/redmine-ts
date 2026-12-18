import type { AppliedIssueUpdate, IssueChange, NotApplied, Refusal } from "../../src/workflows.ts";

export function outcomes(result: AppliedIssueUpdate) {
  // @ts-expect-error only a written update has a diff
  const unnarrowed: unknown = result.diff;
  switch (result.outcome) {
    case "refused": {
      const refusals: Array<Refusal> = result.refusals;
      return [unnarrowed, refusals];
    }
    case "unchanged": {
      // @ts-expect-error an update that sent nothing has no refusals
      const refusals: unknown = result.refusals;
      return [unnarrowed, refusals];
    }
    case "written": {
      const diff: Array<IssueChange> = result.diff;
      const left: Array<NotApplied> = result.not_applied;
      const unverified: "issue" | "notes" | undefined = result.unverified;
      return [unnarrowed, diff, left, unverified];
    }
  }
}

export function notApplied(left: NotApplied) {
  // @ts-expect-error notes have no actual value
  const actual: unknown = left.actual;
  return left.field === "notes" ? [left.wanted.trim(), actual] : [left.wanted, left.actual];
}
