import { HIDDEN } from "../api-keys.ts";
import { snap } from "./text-units.ts";
import { ToolError } from "./errors.ts";
import { CHANGE_CAP, LINE_CAP } from "./diff.ts";
import { invalidInput } from "./invalid-input.ts";

export interface TextEdit {
  readonly old: string;
  readonly new: string;
  readonly count?: number | undefined;
}

/** CRLF compares as LF, and the text comes back with LF. A match that overlaps a placeholder is refused. */
export function applyEdits(text: string, edits: ReadonlyArray<TextEdit>): string {
  return edits.reduce(
    (current, edit, index) =>
      applyEdit(current, lf(edit.old), lf(edit.new), edit.count ?? 1, index),
    lf(text),
  );
}

/** A run of carriage returns before a line feed becomes one line feed, so no CRLF is left. A lone CR stays. */
export const lf = (text: string): string => text.replaceAll(/\r+\n/g, "\n");

function applyEdit(
  text: string,
  old: string,
  replacement: string,
  count: number,
  index: number,
): string {
  const found = occurrences(text, old);
  const placeholders = occurrences(text, HIDDEN);
  if (found.some((at) => placeholders.some((p) => at < p + HIDDEN.length && p < at + old.length))) {
    throw invalidInput(
      `edits[${index}].old overlaps ${HIDDEN}, which stands for the credential in auth. text_edit keeps the credential as it is, so match text around it`,
    );
  }
  const overlap = found.some((at, n) => n > 0 && at - (found[n - 1] ?? 0) < old.length);
  if (found.length === count && !overlap) {
    return text.split(old).join(replacement);
  }
  const where = `edits[${index}].old`;
  if (found.length === 0) {
    const near = closest(text, old);
    refuse(
      "edit_not_found",
      index,
      `${where} does not occur in the text${index > 0 ? " that the edits before it left" : ""}. ${near === undefined ? "No line of the text resembles it." : "closest shows the lines most like it."}`,
      near === undefined ? {} : { closest: near },
    );
  }
  const lines = linesOf(text, found);
  const at = `${where} occurs ${found.length} times, at lines ${lines.join(", ")}`;
  if (count === 1 || overlap) {
    refuse(
      "edit_ambiguous",
      index,
      `${at}${overlap ? ", and they overlap" : ""}. Add surrounding text so that it occurs once${overlap ? "" : `, or pass count: ${found.length} to replace each`}.`,
      { lines },
    );
  }
  refuse("edit_count_mismatch", index, `${at}; count is ${count}.`, { lines });
}

function refuse(
  kind: string,
  index: number,
  reason: string,
  extra: Readonly<Record<string, string | ReadonlyArray<number>>>,
): never {
  const detail = `${reason} Nothing was changed.`;
  throw new ToolError(detail, { kind, edit: index, detail, ...extra });
}

/** Every place `old` starts, overlapping ones included, so that "aa" in "aaa" counts twice. */
function occurrences(text: string, old: string): Array<number> {
  const found: Array<number> = [];
  for (let at = text.indexOf(old); at !== -1; at = text.indexOf(old, at + 1)) {
    found.push(at);
  }
  return found;
}

function linesOf(text: string, places: ReadonlyArray<number>): Array<number> {
  const lines: Array<number> = [];
  let line = 1;
  let from = 0;
  for (const at of places) {
    for (let n = text.indexOf("\n", from); n !== -1 && n < at; n = text.indexOf("\n", n + 1)) {
      line++;
      from = n + 1;
    }
    lines.push(line);
  }
  return lines;
}

/** As many lines as `old` has, aligned on the line most like its first non-blank line. */
export function closest(text: string, old: string): string | undefined {
  const lines = text.split("\n");
  const wanted = old.split("\n");
  const first = Math.max(
    0,
    wanted.findIndex((line) => line.trim() !== ""),
  );
  const pairs = bigrams(wanted[first]?.trim() ?? "");
  let best = -1;
  let score = 0;
  for (const [n, line] of lines.entries()) {
    const likeness = dice(bigrams(line.trim()), pairs);
    if (likeness > score) {
      score = likeness;
      best = n;
    }
  }
  if (best === -1) {
    return undefined;
  }
  const start = Math.max(0, best - first);
  let shown = `@@ line ${start + 1} @@`;
  for (const line of lines.slice(start, start + wanted.length)) {
    const row = `\n  ${line.length > LINE_CAP ? `${line.slice(0, snap(line, LINE_CAP - 1))}…` : line}`;
    if (shown.length + row.length > CHANGE_CAP) {
      break;
    }
    shown += row;
  }
  return shown;
}

function bigrams(text: string): Map<string, number> {
  const pairs = new Map<string, number>();
  for (let at = 0; at < text.length - 1; at++) {
    const pair = text.slice(at, at + 2);
    pairs.set(pair, (pairs.get(pair) ?? 0) + 1);
  }
  return pairs;
}

/** The Sørensen–Dice coefficient of two bigram counts: 1 for the same text, 0 for none in common. */
function dice(a: ReadonlyMap<string, number>, b: ReadonlyMap<string, number>): number {
  let shared = 0;
  let total = 0;
  for (const [pair, count] of a) {
    shared += Math.min(count, b.get(pair) ?? 0);
    total += count;
  }
  for (const count of b.values()) {
    total += count;
  }
  return total === 0 ? 0 : (2 * shared) / total;
}
