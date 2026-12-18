import type { Issue } from "@redmine-ts/sdk";
import { UNTRUSTED } from "../user-text.ts";
import type { JournalEntry } from "./journals.ts";

export function journalHeading(journal: JournalEntry): string {
  return `#note-${journal.note}, ${journal.created_on}, ${journal.user ?? "unknown user"} (journal ${journal.id}${journal.private_notes ? ", private notes" : ""})`;
}

/** A journal's changes, then its notes quoted. */
export function journalBody(journal: JournalEntry): Array<string> {
  const lines = journal.changes.flatMap((change) =>
    "diff" in change
      ? [`- ${change.field}:`, ...diffBlock(change.diff).map((line) => `  ${line}`)]
      : [`- ${change.field}: ${change.from || "none"} → ${change.to || "none"}`],
  );
  if (journal.notes !== "") {
    lines.push(...(journal.changes.length > 0 ? [""] : []), quote(journal.notes));
  }
  return lines;
}

export function journalMarkdown(issue: Issue, journal: JournalEntry): string {
  const lines = [
    `> ${UNTRUSTED}`,
    "",
    `# ${issue.tracker?.name ?? "Issue"} #${issue.id}, ${journalHeading(journal)}`,
    "",
    ...journalBody(journal),
  ];
  return `${lines.join("\n")}\n`;
}

function diffBlock(diff: string): Array<string> {
  const fence = "`".repeat(Math.max(2, ...(diff.match(/`+/g) ?? []).map((run) => run.length)) + 1);
  return [`${fence}diff`, ...diff.split("\n"), fence];
}

export function quote(text: string): string {
  if (text === "") {
    return "";
  }
  return text
    .split(/\r?\n/)
    .map((line) => `> ${line}`.trimEnd())
    .join("\n");
}
