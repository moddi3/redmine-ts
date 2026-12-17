import type { Verdict } from "./events.ts";

export type FieldValue = string | number | boolean | null;

export interface IssueState {
  id: number;
  fields: Record<string, FieldValue>;
  /**
   * Every journal, with its note and the fields its details changed, named like `fields` where they
   * match one, such as `status`, or as `attachment:12` or `relation:relates`.
   */
  journals: Array<{ journal: number; user: number; text: string; fields: Array<string> }>;
}

export type Snapshot = Array<IssueState>;

export type Change =
  | { kind: "field"; issue: number; field: string; from: FieldValue; to: FieldValue }
  | { kind: "note"; issue: number; user: number; text: string }
  | { kind: "journal"; issue: number; user: number; field: string }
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
    const seen = new Set(was.journals.map((journal) => journal.journal));
    const changed = new Set(
      changes.flatMap((c) => (c.kind === "field" && c.issue === issue.id ? [c.field] : [])),
    );
    for (const journal of issue.journals.filter((j) => !seen.has(j.journal))) {
      if (journal.text !== "") {
        changes.push({ kind: "note", issue: issue.id, user: journal.user, text: journal.text });
      }
      // A detail whose field shows no change, such as a value set and set back, is still a write.
      for (const field of journal.fields.filter((f) => !changed.has(f))) {
        changes.push({ kind: "journal", issue: issue.id, user: journal.user, field });
      }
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
      : (change.kind === "field" || change.kind === "journal") &&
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
    case "journal":
      return `#${change.issue} journal detail: ${change.field}`;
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
