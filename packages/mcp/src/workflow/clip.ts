import type { ResultBudget } from "../result-budget.ts";

/** Descriptions and journal notes longer than this are cut, with a marker that says where the rest is. */
export const TEXT_CAP = 4000;

/** A journal's change shown as a diff, such as an edited description, is cut at this many characters. */
export const CHANGE_CAP = 1000;

/** The end of a clip marker, naming the call that returns all of the text, or undefined for text returned whole. */
export type Rest = string | undefined;

/**
 * `text` cut to its first `cap` characters, never inside a surrogate pair, and marked. It comes whole
 * when it fits, and when the marked text would be no smaller than the whole, so that a clip never
 * adds to the result. With `budget`, sizes are the bytes it counts, and otherwise characters.
 */
export function clip(text: string, cap: number, rest: Rest, budget?: ResultBudget): string {
  if (rest === undefined || text.length <= cap) return text;
  const end = snap(text, cap);
  const clipped = `${text.slice(0, end)}${marker(text.length - end, rest)}`;
  const size = (value: string) => (budget === undefined ? value.length : budget.size(value));
  return size(clipped) < size(text) ? clipped : text;
}

/** `at`, or one less where `at` would split a surrogate pair. */
export function snap(text: string, at: number): number {
  return at > 0 && at < text.length && /[\uD800-\uDBFF]/.test(text.charAt(at - 1)) ? at - 1 : at;
}

export function marker(omitted: number, rest: string): string {
  return `\n[clipped: ${omitted} more characters. ${rest}]`;
}

export function journalRest(issueId: number, journalId: number): string {
  return `Call issue_context with issue_id ${issueId}, journals 0 and full [${journalId}] for all of it.`;
}
