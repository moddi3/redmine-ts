import type { Issue } from "@redmine-ts/sdk";
import type { TextRange } from "../text-range.ts";
import { UNTRUSTED } from "../user-text.ts";
import type { JournalEntry } from "../workflows/journals.ts";
import { overviewLine, textReadLine } from "./overview.ts";

export function journalHeading(journal: JournalEntry): string {
  return `#note-${journal.note}, ${journal.created_on}, ${journal.user ?? "unknown user"} (journal ${journal.id}${journal.private_notes ? ", private notes" : ""})`;
}

export function journalBody(
  journal: JournalEntry & { readonly notes_range?: TextRange },
): Array<string> {
  const lines = journal.changes.flatMap((change) => {
    if (!("diff" in change)) {
      return [`- ${change.field}: ${change.from || "none"} → ${change.to || "none"}`];
    }
    const more =
      change.journal_uri === undefined
        ? []
        : [textReadLine("part of this diff; all of it", { uri: change.journal_uri })];
    return [
      `- ${change.field}:`,
      ...[...diffBlock(change.diff), ...more].map((line) => `  ${line}`),
    ];
  });
  if (journal.notes !== "") {
    lines.push(...(journal.changes.length > 0 ? [""] : []), quote(journal.notes));
    if (journal.notes_range !== undefined) {
      lines.push("", overviewLine(journal.notes_range));
    }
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
