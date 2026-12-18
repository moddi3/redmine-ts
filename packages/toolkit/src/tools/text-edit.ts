import { RedmineError } from "@redmine-ts/sdk";
import { z } from "zod";
import { HIDDEN, hideKeys } from "../api-keys.ts";
import { BY_METHOD } from "../catalog-tools.ts";
import { wholeText } from "../text-range.ts";
import { journalOf, journalUri, parseTextUri, wikiUri } from "../text-resources.ts";
import type { ToolSpec } from "../tools.ts";
import { defineTool } from "./define.ts";
import type { Assert, Equals } from "./define.ts";
import { AfterWrite, afterWriteResult, checkSeenJournal, SEEN_JOURNAL_ID } from "./seen-journal.ts";
import { bestEffort, ToolError } from "../workflows/errors.ts";
import { lineDiff } from "../workflows/diff.ts";
import { invalidInput } from "../workflows/invalid-input.ts";
import type { Journal } from "../workflows/journals.ts";
import { findOwnJournal, journalsAfterWrite, newestOf } from "../workflows/read-back.ts";
import { applyEdits, lf } from "../workflows/text-edits.ts";
import type { TextEdit } from "../workflows/text-edits.ts";

type Target =
  | { readonly kind: "description"; readonly issueId: number }
  | { readonly kind: "notes"; readonly issueId: number; readonly journalId: number }
  | {
      readonly kind: "wiki";
      readonly projectId: string;
      readonly title: string;
      readonly version: number | undefined;
    };

const EDITABLE =
  "redmine://issues/{id}/description, redmine://issues/{id}/journals/{journal_id}/notes and redmine://projects/{project_id}/wiki/{title}{?version}";

function targetOf(uri: string): Target {
  const { name, segments: [first = "", second = "", third] = [] } = parseTextUri(uri) ?? {};
  switch (name) {
    case "issue_description":
      return { kind: "description", issueId: Number(first) };
    case "journal_notes":
      return { kind: "notes", issueId: Number(first), journalId: Number(second) };
    case "wiki_page_text":
      return {
        kind: "wiki",
        projectId: first,
        title: second,
        version: third === undefined ? undefined : Number(third),
      };
    default:
      throw invalidInput(`uri ${uri} is not editable. text_edit edits ${EDITABLE}`);
  }
}

const Overwrote = z
  .object({
    diff: z.string().describe("The change this edit replaced."),
  })
  .describe(
    "Present when another save changed the description between text_edit's hash check and its write, so this edit replaced it. Nothing was undone; apply that change again if it is still wanted.",
  );

const Edit = z.strictObject({
  old: z
    .string()
    .min(1)
    .describe("Text to find, exactly as the text has it; CRLF and LF compare equal."),
  new: z.string().describe("Text to put in its place; empty removes old."),
  count: z
    .int()
    .min(1)
    .optional()
    .describe(
      "How many times old occurs, 1 by default; each is replaced. Count it in the whole text, not only in the part read.",
    ),
});

/** Fails to compile when an edit's schema and `TextEdit` drift apart. */
declare const _mirrors: [Assert<Equals<z.output<typeof Edit>, TextEdit>>];

export const textEditTool: ToolSpec = defineTool({
  name: "text_edit",
  title: "Edit a long text",
  description: [
    "Changes part of a description, a journal's notes or a wiki page by old and new text, without sending the whole text.",
    "A text changed since the read that gave hash is refused with text_changed.",
    "All edits apply or none: edit_not_found shows the closest lines, edit_ambiguous and edit_count_mismatch the line of each match.",
    "For a description, pass seen_journal_id.",
    "Returns {uri, hash, total_length, diff}, with journal, seen_journal_id and unseen_after_write for a description, version for a wiki page, and overwrote when another save landed between its read and write.",
  ].join(" "),
  input: z.strictObject({
    uri: z
      .string()
      .min(1)
      .describe(`The text to edit: a <field>_range.uri, or one of ${EDITABLE}.`),
    hash: z
      .string()
      .min(1)
      .describe(
        "The text's hash from the read: <field>_hash, <field>_range.hash, text_read's range.hash, or the hash of the last text_edit.",
      ),
    edits: z
      .array(Edit)
      .min(1)
      .describe("Applied in order, each to the text the edits before it left."),
    comment: z
      .string()
      .optional()
      .describe(
        "A description edit's journal notes, or a wiki version's comment. Refused for a journal's notes.",
      ),
    seen_journal_id: SEEN_JOURNAL_ID.describe(
      `For a description only. ${SEEN_JOURNAL_ID.description ?? ""}`,
    ),
  }),
  output: z.object({
    uri: z.string().describe("The edited text; for a wiki page, its new version."),
    hash: z.string().describe("The edited text's hash, for the next text_edit or text_read."),
    total_length: z.int().describe("The length of the edited text."),
    diff: z
      .string()
      .describe(
        "The changed lines, as issue_context shows a description change, cut to about 1000 characters.",
      ),
    journal_uri: z
      .string()
      .optional()
      .describe(
        "Present when diff leaves anything out: the journal of the edit as Markdown with the whole diff, for text_read.",
      ),
    journal: z
      .object({
        id: z.int().describe("The journal's id, which journals_update takes."),
        note: z
          .int()
          .describe("N in the issue page's #note-N, counted as issue_context counts it."),
      })
      .optional()
      .describe(
        "For a description: the journal that records the edit. Absent when reading it back failed; the edit was saved all the same.",
      ),
    version: z.int().optional().describe("For a wiki page: the new version."),
    overwrote: Overwrote.optional(),
    ...AfterWrite.shape,
  }),
  ...BY_METHOD.PUT,
  run: async (rm, { uri, hash, edits, comment, seen_journal_id: seen }, context) => {
    const target = targetOf(uri);
    if (target.kind === "notes" && comment !== undefined) {
      throw invalidInput(
        "comment is for a description or a wiki page. An edit of a journal's notes keeps no comment",
      );
    }
    if (target.kind !== "description" && seen !== undefined) {
      throw invalidInput(
        "seen_journal_id is for an issue description. A journal's notes or a wiki page has no journals to check",
      );
    }
    for (const [index, edit] of edits.entries()) {
      if (edit.old.includes(HIDDEN) || edit.new.includes(HIDDEN)) {
        throw invalidInput(
          `edits[${index}] holds ${HIDDEN}, which stands for the credential in auth in what the tools return. text_edit keeps the credential where the text has it, so leave the placeholder out of old and new`,
        );
      }
    }
    const note = comment === "" ? undefined : comment;
    const { redact, credentials, unhidden } = context;
    // Redmine stores a description with CRLF, so writing CRLF keeps the returned hash equal to the next read's.
    const crlf = (text: string) => target.kind === "description" || text.includes("\r\n");
    const prepare = async (text: string) => {
      const keys = hideKeys(text, credentials);
      if (keys === undefined) {
        throw invalidInput(
          "hiding one of the server's credentials forms another in the text, so text_edit cannot edit it. Nothing was written",
        );
      }
      const { text: shown, hidden } = keys;
      const current = await wholeText(shown, uri);
      if (current.hash !== hash) {
        throw textChanged(uri, hash, current.hash);
      }
      const changed = applyEdits(shown, edits);
      if (changed === lf(shown)) {
        throw invalidInput("the edits leave the text as it was, so nothing was written");
      }
      const after = crlf(text) ? changed.replaceAll("\n", "\r\n") : changed;
      const parts = after.split(HIDDEN);
      if (parts.length !== hidden.length + 1) {
        throw invalidInput(
          `the edits would form ${HIDDEN}, which stands for the credential in auth, so nothing was written`,
        );
      }
      const edited = parts.reduce((real, part, index) => `${real}${hidden[index - 1]}${part}`);
      return { shown, edited, after, ...lineDiff(shown, after, true) };
    };
    switch (target.kind) {
      case "notes": {
        const issue = await unhidden.issues.get({
          issue_id: target.issueId,
          include: ["journals"],
        });
        const edit = await prepare(journalOf(issue, target.journalId).notes ?? "");
        await rm.journals.update({ journal_id: target.journalId, notes: edit.edited });
        return { structured: await result(uri, edit.after, edit.diff) };
      }
      case "wiki": {
        const page = { project_id: target.projectId, wiki_page_title: target.title };
        const { text, version } =
          target.version === undefined
            ? await unhidden.wiki.get(page)
            : await unhidden.wiki.getVersion({ ...page, version_id: target.version });
        const edit = await prepare(text);
        try {
          await rm.wiki.update({
            ...page,
            text: edit.edited,
            version,
            ...(note === undefined ? {} : { comments: note }),
          });
        } catch (error) {
          if (RedmineError.is(error, "conflict")) {
            const now = await bestEffort(
              async () => (await wholeText(redact((await unhidden.wiki.get(page)).text), uri)).hash,
              undefined,
            );
            throw textChanged(uri, hash, now);
          }
          throw error;
        }
        const next = wikiUri(target.projectId, target.title, version + 1);
        return {
          structured: { ...(await result(next, edit.after, edit.diff)), version: version + 1 },
        };
      }
      case "description": {
        const issue = await unhidden.issues.get({
          issue_id: target.issueId,
          include: ["journals"],
        });
        if (seen !== undefined) {
          await checkSeenJournal(rm, context, issue, seen);
        }
        const newest = newestOf(issue.journals ?? []);
        const edit = await prepare(issue.description ?? "");
        await rm.issues.update({
          issue_id: target.issueId,
          description: edit.edited,
          ...(note === undefined ? {} : { notes: note }),
        });
        const { issue: after, added } = await findOwnJournal(
          rm,
          context.lookups,
          target.issueId,
          newest,
          (journal) => {
            const change = descriptionChange(journal);
            return change !== undefined && stored(change.new_value ?? "") === stored(edit.after);
          },
        );
        const gap = afterWriteResult(
          seen === undefined || after === undefined
            ? undefined
            : journalsAfterWrite(after, seen, added?.journal),
        );
        const change = added && descriptionChange(added.journal);
        if (added === undefined || change === undefined) {
          return { structured: { ...(await result(uri, edit.after, edit.diff)), ...gap } };
        }
        const replaced = change.old_value ?? "";
        const overwrote = (await wholeText(replaced, uri)).hash !== hash;
        return {
          structured: {
            ...(await result(uri, change.new_value ?? "", edit.diff)),
            journal: { id: added.journal.id, note: added.note },
            ...(edit.cut ? { journal_uri: journalUri(target.issueId, added.journal.id) } : {}),
            ...(overwrote
              ? { overwrote: { diff: lineDiff(edit.shown, replaced, true).diff } }
              : {}),
            ...gap,
          },
        };
      }
    }
  },
});

async function result(uri: string, text: string, diff: string) {
  return { uri, hash: (await wholeText(text, uri)).hash, total_length: text.length, diff };
}

function textChanged(uri: string, sent: string, now: string | undefined): ToolError {
  return new ToolError(
    `The text at ${uri} changed since the read with hash ${sent}. Nothing was written. Read it again, such as with text_read, and send the edits with its new hash.`,
    { kind: "text_changed", uri, ...(now === undefined ? {} : { hash: now }) },
  );
}

function descriptionChange(journal: Journal): Journal["details"][number] | undefined {
  return journal.details.find(
    (detail) => detail.property === "attr" && detail.name === "description",
  );
}

/** As Redmine compares a stored description: every line break as LF. */
const stored = (text: string): string => text.replaceAll(/\r\n?/g, "\n");
