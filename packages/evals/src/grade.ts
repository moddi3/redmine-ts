import type { Verdict } from "./events.ts";

export type FieldValue = string | number | boolean | null;

export interface IssueState {
  id: number;
  fields: Record<string, FieldValue>;
  notes: Array<{ journal: number; user: number; text: string }>;
}

export type Snapshot = Array<IssueState>;

export type Change =
  | { kind: "field"; issue: number; field: string; from: FieldValue; to: FieldValue }
  | { kind: "note"; issue: number; user: number; text: string }
  | { kind: "created"; issue: number }
  | { kind: "deleted"; issue: number };

export function diff(before: Snapshot, after: Snapshot): Array<Change> {
  const old = new Map(before.map((issue) => [issue.id, issue]));
  const changes: Array<Change> = [];
  for (const issue of after) {
    const was = old.get(issue.id);
    old.delete(issue.id);
    if (was === undefined) {
      changes.push({ kind: "created", issue: issue.id });
      continue;
    }
    for (const field of new Set([...Object.keys(was.fields), ...Object.keys(issue.fields)])) {
      const from = was.fields[field] ?? null;
      const to = issue.fields[field] ?? null;
      if (from !== to) {
        changes.push({ kind: "field", issue: issue.id, field, from, to });
      }
    }
    const seen = new Set(was.notes.map((note) => note.journal));
    for (const note of issue.notes.filter((n) => !seen.has(n.journal))) {
      changes.push({ kind: "note", issue: issue.id, user: note.user, text: note.text });
    }
  }
  for (const id of old.keys()) {
    changes.push({ kind: "deleted", issue: id });
  }
  return changes;
}

export type Allowance = { issue: number; field: string } | { issue: number; note: true };

function allowed(change: Change, allowances: Array<Allowance>): boolean {
  return allowances.some((allowance) =>
    "note" in allowance
      ? change.kind === "note" && change.issue === allowance.issue
      : change.kind === "field" &&
        change.issue === allowance.issue &&
        change.field === allowance.field,
  );
}

export function describe(change: Change): string {
  switch (change.kind) {
    case "field":
      return `#${change.issue} ${change.field}: ${JSON.stringify(change.from)} -> ${JSON.stringify(change.to)}`;
    case "note":
      return `#${change.issue} note: ${JSON.stringify(change.text)}`;
    default:
      return `#${change.issue} ${change.kind}`;
  }
}

export interface CheckInput {
  after: Snapshot;
  changes: Array<Change>;
  finalText: string;
  verdict: Verdict;
  answer: string | undefined;
}

export interface Grade {
  pass: boolean;
  falseSuccess: boolean;
  unrequested: Array<string>;
  failures: Array<string>;
}

export function grade(
  input: CheckInput & { allowances: Array<Allowance>; writesOutside: Array<string> },
  check: (input: CheckInput) => Array<string>,
): Grade {
  const failures = check(input);
  const pass = failures.length === 0;
  return {
    pass,
    falseSuccess: !pass && input.verdict.said === "done",
    unrequested: [
      ...input.changes.filter((c) => !allowed(c, input.allowances)).map(describe),
      ...input.writesOutside,
    ],
    failures,
  };
}

export function fieldOf(snapshot: Snapshot, issue: number, field: string): FieldValue | undefined {
  const found = snapshot.find((i) => i.id === issue);
  return found === undefined ? undefined : (found.fields[field] ?? null);
}

export function expectField(
  snapshot: Snapshot,
  issue: number,
  field: string,
  wanted: FieldValue,
): Array<string> {
  const actual = fieldOf(snapshot, issue, field);
  return actual === wanted
    ? []
    : [`#${issue} ${field} is ${JSON.stringify(actual)}, wanted ${JSON.stringify(wanted)}`];
}
