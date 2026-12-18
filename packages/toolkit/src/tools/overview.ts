import { jsonBytes } from "../result-budget.ts";
import type { ResultBudget } from "../result-budget.ts";
import { startWithin, wholeText } from "../text-range.ts";
import type { TextRange } from "../text-range.ts";

/** The most bytes an overview's text takes as JSON. */
export function overviewSize({ bytes }: ResultBudget): number {
  return Math.floor(bytes / 8);
}

export interface Overview {
  readonly text: string;
  readonly range: TextRange;
}

/**
 * The start of `text` that takes `overviewSize` bytes as JSON, as range 0 of `uri`, or undefined when the text is
 * smaller or when `field` and `<field>_range` would take as many bytes as `field` whole with `<field>_hash`.
 */
export async function overview(
  text: string,
  uri: string,
  field: string,
  budget: ResultBudget,
): Promise<Overview | undefined> {
  const size = overviewSize(budget);
  if (jsonBytes(text) <= size) {
    return undefined;
  }
  const end = startWithin(text, size);
  const { hash } = await wholeText(text, uri);
  const cut = {
    text: text.slice(0, end),
    range: {
      offset: 0,
      next_offset: end,
      total_length: text.length,
      remaining: text.length - end,
      uri,
      hash,
    },
  };
  const shown = { [field]: cut.text, [`${field}_range`]: cut.range };
  const whole = { [field]: text, [`${field}_hash`]: hash };
  return budget.size(shown) < budget.size(whole) ? cut : undefined;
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
