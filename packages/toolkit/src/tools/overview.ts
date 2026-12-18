import { jsonBytes } from "../result-budget.ts";
import type { ResultBudget } from "../result-budget.ts";
import { rangeOf, startWithin, withTextField } from "../text-range.ts";
import type { TextPart, TextRange, WholeText } from "../text-range.ts";

/** The most bytes an overview's text takes as JSON. */
export function overviewSize({ bytes }: ResultBudget): number {
  return Math.floor(bytes / 8);
}

/**
 * The start of `whole` that takes `overviewSize` bytes as JSON, or undefined when the text is smaller or when `field`
 * and `<field>_range` would take as many bytes as `field` whole with `<field>_hash`.
 */
export function overview(
  whole: WholeText,
  field: string,
  budget: ResultBudget,
): TextPart | undefined {
  const size = overviewSize(budget);
  if (jsonBytes(whole.text) <= size) {
    return undefined;
  }
  const end = startWithin(whole.text, size);
  const cut = { text: whole.text.slice(0, end), range: rangeOf(whole, 0, end) };
  return budget.size(withTextField({}, field, cut)) < budget.size(withTextField({}, field, whole))
    ? cut
    : undefined;
}

export function textReadLine(
  lead: string,
  call: { readonly uri: string; readonly offset?: number },
): string {
  return `[${lead}: text_read ${JSON.stringify(call)}]`;
}

export function overviewLine({ next_offset, total_length, uri }: TextRange): string {
  const offset = next_offset ?? total_length;
  return textReadLine(`shown ${offset} of ${total_length} characters; the rest`, { uri, offset });
}
