import { RedmineError } from "@redmine-ts/sdk";
import { z } from "zod";
import { HIDDEN } from "../api-keys.ts";
import { BY_METHOD } from "../catalog-tools.ts";
import { wholeText } from "../text-range.ts";
import {
  DESCRIPTION_URI,
  journalOf,
  journalUri,
  NOTES_URI,
  WIKI_TEXT_URI,
  wikiUri,
} from "../text-resources.ts";
import type { Client, ToolContext, ToolSpec } from "../tools.ts";
import { bestEffort, defineTool, ToolError } from "./define.ts";
import { lineDiff } from "./diff.ts";
import { invalidInput } from "./invalid-input.ts";
import { noteNumber } from "./journals.ts";
import type { Journal } from "./journals.ts";
import { applyEdits } from "./text-edits.ts";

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
  const description = DESCRIPTION_URI.exec(uri);
  if (description !== null) {
    return { kind: "description", issueId: Number(description[1]) };
  }
  const notes = NOTES_URI.exec(uri);
  if (notes !== null) {
    return { kind: "notes", issueId: Number(notes[1]), journalId: Number(notes[2]) };
  }
  const wiki = WIKI_TEXT_URI.exec(uri);
  if (wiki !== null) {
    try {
      return {
        kind: "wiki",
        projectId: decodeURIComponent(wiki[1] ?? ""),
        title: decodeURIComponent(wiki[2] ?? ""),
        version: wiki[3] === undefined ? undefined : Number(wiki[3]),
      };
    } catch {
      // A malformed escape is refused below like any other URI.
    }
  }
  throw invalidInput(`uri ${uri} is not editable. text_edit edits ${EDITABLE}`);
}

const Overwrote = z
  .object({
    diff: z
      .string()
      .describe(
        "The change another save made between the read that gave hash and this edit, which this edit replaced.",
      ),
  })
  .describe(
    "Present when another save changed the description after text_edit compared hash and before it wrote, so the edit replaced that change. Nothing was undone; apply that change again if it is still wanted.",
  );

export const textEditTool: ToolSpec = defineTool({
  name: "text_edit",
  title: "Edit a long text",
  description: [
    "Changes part of a description, a journal's notes or a wiki page by old and new text, without sending the whole text.",
    `uri: a <field>_range.uri or one of ${EDITABLE}.`,
    "hash: <field>_hash or <field>_range.hash from the read, or hash from the last text_edit. A text changed since is refused with text_changed.",
    "Each edit applies to the text the edits before it left, and its old must occur there exactly count times, 1 by default. All edits apply or none: edit_not_found shows the closest lines, edit_ambiguous and edit_count_mismatch the line of each match.",
    "comment: the journal notes of a description edit, or a wiki version's comment.",
    "Returns {uri, hash, total_length, diff}, with journal for a description, version for a wiki page, and overwrote when another save landed between its read and write.",
  ].join(" "),
  input: z.strictObject({
    uri: z.string().min(1).describe("The text to edit, such as redmine://issues/7/description."),
    hash: z
      .string()
      .min(1)
      .describe(
        "The text's hash from the read: <field>_hash, <field>_range.hash, text_read's range.hash, or the hash of the last text_edit.",
      ),
    edits: z
      .array(
        z.strictObject({
          old: z
            .string()
            .min(1)
            .describe(
              "Text to find, exactly as the text has it; line breaks compare equal whether CRLF or LF.",
            ),
          new: z.string().describe("Text to put in its place; empty removes old."),
          count: z
            .int()
            .min(1)
            .optional()
            .describe(
              "How many times old occurs, 1 by default; every occurrence is replaced, such as to rename a term everywhere. Count it in the whole text, not only in the part read.",
            ),
        }),
      )
      .min(1)
      .describe("Applied in order, each to the text the edits before it left."),
    comment: z
      .string()
      .optional()
      .describe(
        "For a description, notes of the journal that records the edit; for a wiki page, the version's comment. Refused for a journal's notes.",
      ),
  }),
  output: z.object({
    uri: z.string().describe("The edited text; for a wiki page, its new version."),
    hash: z.string().describe("The edited text's hash, for the next text_edit or text_read."),
    total_length: z.int().describe("The length of the edited text."),
    diff: z
      .string()
      .describe(
        "The changed lines, - old and + new, with one unchanged line around each run, as issue_context shows a description change, cut to about 1000 characters.",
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
  }),
  ...BY_METHOD.PUT,
  run: async (rm, { uri, hash, edits, comment }, context) => {
    const target = targetOf(uri);
    if (target.kind === "notes" && comment !== undefined) {
      throw invalidInput(
        "comment is for a description or a wiki page. An edit of a journal's notes keeps no comment",
      );
    }
    for (const [index, edit] of edits.entries()) {
      if (edit.old.includes(HIDDEN) || edit.new.includes(HIDDEN)) {
        throw invalidInput(
          `edits[${index}] holds ${HIDDEN}, which stands for the server's credential in what the tools return. text_edit keeps the credential where the text has it, so leave the placeholder out of old and new`,
        );
      }
    }
    const note = comment === "" ? undefined : comment;
    const { redact, unhidden } = context;
    const prepare = async (text: string): Promise<Prepared> => {
      const shown = redact(text);
      const current = await wholeText(shown, uri);
      if (current.hash !== hash) {
        throw textChanged(uri, hash, current.hash);
      }
      const edited = applyEdits(text, edits);
      if (edited === text) {
        throw new ToolError(`The edits leave the text at ${uri} as it was. Nothing was written.`, {
          kind: "invalid_input",
          detail: "The edits leave the text as it was.",
        });
      }
      const after = redact(edited);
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
        return { structured: await edited(uri, edit.after, edit.diff) };
      }
      case "wiki": {
        const page = { project_id: target.projectId, wiki_page_title: target.title };
        const { text, version } =
          target.version === undefined
            ? await unhidden.wiki.get(page)
            : {
                text: (await unhidden.wiki.getVersion({ ...page, version_id: target.version }))
                  .text,
                version: target.version,
              };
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
            throw textChanged(uri, hash, await currentHash(context, page, uri));
          }
          throw error;
        }
        const next = wikiUri(target.projectId, target.title, version + 1);
        return {
          structured: { ...(await edited(next, edit.after, edit.diff)), version: version + 1 },
        };
      }
      case "description": {
        const issue = await unhidden.issues.get({
          issue_id: target.issueId,
          include: ["journals"],
        });
        const newest = Math.max(0, ...(issue.journals ?? []).map((journal) => journal.id));
        const edit = await prepare(issue.description ?? "");
        await rm.issues.update({
          issue_id: target.issueId,
          description: edit.edited,
          ...(note === undefined ? {} : { notes: note }),
        });
        const found = await ownJournal(rm, context, target.issueId, newest, edit.after);
        if (found === undefined) {
          return { structured: await edited(uri, edit.after, edit.diff) };
        }
        const { journal, note: number, stored, replaced } = found;
        const overwrote = (await wholeText(replaced, uri)).hash !== hash;
        return {
          structured: {
            ...(await edited(uri, stored, edit.diff)),
            journal: { id: journal.id, note: number },
            ...(edit.cut ? { journal_uri: journalUri(target.issueId, journal.id) } : {}),
            ...(overwrote
              ? { overwrote: { diff: lineDiff(edit.shown, replaced, true).diff } }
              : {}),
          },
        };
      }
    }
  },
});

interface Prepared {
  /** The text as read, with the credential hidden. */
  readonly shown: string;
  /** The text to write, with the credential where the text had it. */
  readonly edited: string;
  /** `edited` with the credential hidden. */
  readonly after: string;
  readonly diff: string;
  readonly cut: boolean;
}

async function edited(uri: string, text: string, diff: string) {
  return { uri, hash: (await wholeText(text, uri)).hash, total_length: text.length, diff };
}

function textChanged(uri: string, sent: string, now: string | undefined): ToolError {
  return new ToolError(
    `The text at ${uri} changed since the read with hash ${sent}. Nothing was written. Read it again, such as with text_read, and send the edits with its new hash.`,
    { kind: "text_changed", uri, ...(now === undefined ? {} : { hash: now }) },
  );
}

async function currentHash(
  { redact, unhidden }: ToolContext,
  page: { readonly project_id: string; readonly wiki_page_title: string },
  uri: string,
): Promise<string | undefined> {
  return bestEffort(
    async () => (await wholeText(redact((await unhidden.wiki.get(page)).text), uri)).hash,
    undefined,
  );
}

/**
 * The journal of the key's user, newer than `newest`, that set the description to `after`, with the
 * description as Redmine stored it and the one it replaced. Undefined when reading it back fails or more than
 * one journal matches.
 */
async function ownJournal(
  rm: Client,
  { lookups }: ToolContext,
  issueId: number,
  newest: number,
  after: string,
): Promise<{ journal: Journal; note: number; stored: string; replaced: string } | undefined> {
  const [issue, me] = await Promise.all([
    bestEffort(() => rm.issues.get({ issue_id: issueId, include: ["journals"] }), undefined),
    bestEffort(() => lookups.currentUser(), undefined),
  ]);
  if (issue === undefined || me === undefined) {
    return undefined;
  }
  const journals = issue.journals ?? [];
  const matching = journals.flatMap((journal) => {
    const detail = journal.details.find(
      (change) => change.property === "attr" && change.name === "description",
    );
    return journal.id > newest &&
      journal.user?.id === me.id &&
      detail !== undefined &&
      lf(detail.new_value ?? "") === lf(after)
      ? [{ journal, stored: detail.new_value ?? "", replaced: detail.old_value ?? "" }]
      : [];
  });
  const [only, ...more] = matching;
  return only === undefined || more.length > 0
    ? undefined
    : { ...only, note: noteNumber(journals, only.journal) };
}

const lf = (text: string) => text.replaceAll(/\r\n?/g, "\n");
