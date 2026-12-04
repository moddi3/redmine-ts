import type { ResultBudget } from "../result-budget.ts";

export const TEXT_CAP = 4000;

export const CHANGE_CAP = 1000;

export const NEVER_CLIP: unique symbol = Symbol("never clip");

export type Rest = string | typeof NEVER_CLIP;

export function clip(text: string, cap: number, rest: Rest, budget?: ResultBudget): string {
  if (rest === NEVER_CLIP || text.length <= cap) {
    return text;
  }
  const end = /[\uD800-\uDBFF]/.test(text.charAt(cap - 1)) ? cap - 1 : cap;
  const clipped = `${text.slice(0, end)}${marker(text.length - end, rest)}`;
  const size = (value: string) => (budget === undefined ? value.length : budget.size(value));
  return size(clipped) < size(text) ? clipped : text;
}

export function marker(omitted: number, rest: string): string {
  return `\n[clipped: ${omitted} more characters. ${rest}]`;
}

export function journalRest(issueId: number, journalId: number): string {
  return `Call issue_context with issue_id ${issueId}, journals 0 and full [${journalId}] for all of it.`;
}
