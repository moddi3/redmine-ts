import type { ResultBudget } from "./result-budget.ts";
import { readPinned, WHOLE_TEXT_TEMPLATES } from "./text-resources.ts";
import type { Reading, TextTemplate } from "./text-resources.ts";
import type { Client } from "./tools.ts";
import { DEFAULT_JOURNALS, issueMarkdown } from "./tools/issue-context.ts";

const ISSUE_TEMPLATE: TextTemplate = {
  uriTemplate: "redmine://issues/{id}",
  name: "issue",
  title: "Redmine issue",
  description: `One issue as Markdown: its fields, description, allowed statuses, relations, subtasks, attachments, watchers and the newest ${DEFAULT_JOURNALS} journals with names resolved. The same data as the issue_context tool.`,
  mimeType: "text/markdown",
};

const ISSUE_URI = /^redmine:\/\/issues\/([1-9]\d*)$/;

export const TEXT_TEMPLATES: ReadonlyArray<TextTemplate> = [
  ISSUE_TEMPLATE,
  ...WHOLE_TEXT_TEMPLATES,
];

export async function readText(
  rm: Client,
  reading: Reading & { readonly checklists: boolean; readonly budget: ResultBudget },
  uri: string,
): Promise<{ readonly text: string; readonly mimeType: string } | undefined> {
  const id = ISSUE_URI.exec(uri)?.[1];
  if (id !== undefined) {
    const { lookups, checklists, budget } = reading;
    const text = await issueMarkdown(rm, lookups, Number(id), checklists, budget);
    // The MCP server sends the keys in this order, as the issue resource always has.
    return { mimeType: ISSUE_TEMPLATE.mimeType, text };
  }
  const read = await readPinned(rm, reading, uri);
  return read && { text: read.text, mimeType: read.mimeType };
}
