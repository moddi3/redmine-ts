import { snap } from "../text-range.ts";
import { ToolError } from "./define.ts";
import { CHANGE_CAP, LINE_CAP } from "./diff.ts";

export interface TextEdit {
  readonly old: string;
  readonly new: string;
  readonly count?: number | undefined;
}

/**
 * `text` with each edit applied in order to the text the edits before it left. An edit applies when its `old`
 * occurs exactly `count` times, 1 by default, and replaces each occurrence; otherwise it throws a ToolError
 * that names the edit. CRLF compares as LF, and a text with CRLF comes back with CRLF.
 */
export function applyEdits(text: string, edits: ReadonlyArray<TextEdit>): string {
  const edited = edits.reduce(
    (current, edit, index) =>
      applyEdit(current, lf(edit.old), lf(edit.new), edit.count ?? 1, index),
    lf(text),
  );
  return text.includes("\r\n") ? edited.replaceAll("\n", "\r\n") : edited;
}

const lf = (text: string) => text.replaceAll("\r\n", "\n");

function applyEdit(
  text: string,
  old: string,
  replacement: string,
  count: number,
  index: number,
): string {
  const found = occurrences(text, old);
  const apart = found.every((at, n) => n === 0 || at - (found[n - 1] ?? 0) >= old.length);
  if (found.length === count && apart) {
    let edited = "";
    let from = 0;
    for (const at of found) {
      edited += text.slice(from, at) + replacement;
      from = at + old.length;
    }
    return edited + text.slice(from);
  }
  const where = `edits[${index}].old`;
  if (found.length === 0) {
    const near = closest(text, old);
    return refuse(
      "edit_not_found",
      index,
      `${where} does not occur in the text${index > 0 ? " that the edits before it left" : ""}. ${near === undefined ? "No line of the text resembles it." : "closest shows the lines most like it."} Nothing was changed.`,
      near === undefined ? {} : { closest: near },
    );
  }
  const lines = linesOf(text, found);
  const at = `${found.length} times, at lines ${lines.join(", ")}`;
  if (count === 1 || !apart) {
    return refuse(
      "edit_ambiguous",
      index,
      `${where} occurs ${at}${apart ? "" : ", and they overlap"}. Add surrounding text so that it occurs once${apart ? `, or pass count: ${found.length} to replace each` : ""}. Nothing was changed.`,
      { lines },
    );
  }
  return refuse(
    "edit_count_mismatch",
    index,
    `${where} occurs ${at}; count is ${count}. Nothing was changed.`,
    { lines },
  );
}

function refuse(
  kind: string,
  index: number,
  detail: string,
  extra: Readonly<Record<string, string | ReadonlyArray<number>>>,
): never {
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

/**
 * The lines of `text` most like `old`, as many as `old` has, from the line most like its first line that is not
 * blank, in the diff format of issue_context with only unchanged lines. Undefined when no line shares two
 * characters in a row with it.
 */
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
