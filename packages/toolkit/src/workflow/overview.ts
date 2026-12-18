import type { ResultBudget } from "../result-budget.ts";
import { snap, wholeText } from "../text-range.ts";
import type { TextRange } from "../text-range.ts";

/** How much of a long description or note issue_context and the issue resource show before the rest. */
export function overviewSize(_budget: ResultBudget): number {
  return 4000;
}

export interface Overview {
  readonly text: string;
  readonly range: TextRange;
}

/**
 * The first `overviewSize` characters of `text` as range 0 of `uri`, or undefined when the text is shorter or when
 * `field` and `<field>_range` would take as many bytes as `field` whole.
 */
export async function overview(
  text: string,
  uri: string,
  field: string,
  budget: ResultBudget,
): Promise<Overview | undefined> {
  const size = overviewSize(budget);
  if (text.length <= size) {
    return undefined;
  }
  const end = snap(text, size);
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
  return budget.size(shown) < budget.size({ [field]: text }) ? cut : undefined;
}

/** A Markdown line that names the text_read call for what it leaves out, such as the rest of a note. */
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
