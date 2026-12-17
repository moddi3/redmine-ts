/**
 * The choices of Text formatting in Redmine 6.1 and 7.0's settings, by the names Redmine stores.
 * `none` is the blank choice, which Redmine labels "none" and renders as plain text.
 */
export const TEXT_FORMATTINGS = ["common_mark", "textile", "none"] as const;

export type TextFormatting = (typeof TEXT_FORMATTINGS)[number];

export function checkTextFormatting(value: string | undefined): void {
  if (value !== undefined && !TEXT_FORMATTINGS.some((name) => name === value)) {
    throw new TypeError(`textFormatting must be one of ${TEXT_FORMATTINGS.join(", ")}`);
  }
}

export const WRITING_TEXT: Readonly<Record<TextFormatting, string>> = {
  common_mark:
    "This Redmine renders text as CommonMark (GitHub Flavored Markdown): write descriptions, notes and wiki pages in it.",
  textile:
    "This Redmine renders text as Textile, not Markdown: write descriptions, notes and wiki pages in Textile.",
  none: "This Redmine shows text as written, without formatting: write descriptions, notes and wiki pages as plain text.",
};
