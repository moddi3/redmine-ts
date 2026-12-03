// What a write through issues_update or issues_transition added, read back from the issue: the journal
// its notes went into, which an agent cites as #note-N or edits with journals_update, and the files its
// uploads attached. The agent learns both without reading the issue again.

import type { Issue } from "@redmine-ts/sdk";
import { z } from "zod";
import { allows } from "../tools.ts";
import type { Client, ToolContext } from "../tools.ts";
import { bestEffort } from "./define.ts";
import { noteNumber } from "./journals.ts";
import type { Journal } from "./journals.ts";
import type { Lookups } from "./lookups.ts";

export const AddedJournal: z.ZodObject<{ id: z.ZodInt; note: z.ZodInt }> = z
  .object({
    id: z.int().describe("The journal's id, which journals_update takes."),
    note: z.int().describe("N in the issue page's #note-N, counted as issue_context counts it."),
  })
  .describe(
    "With notes that are not blank: the journal they were added in. Absent when it cannot be told for sure, such as when the same user adds the same notes to the issue at the same time, or when reading it back fails. The notes were added all the same, so do not send them again.",
  );

export type AddedJournal = z.output<typeof AddedJournal>;

/** One file as issue_context lists it in attachments. */
const AttachedFile: z.ZodObject<{
  id: z.ZodInt;
  filename: z.ZodString;
  filesize: z.ZodInt;
  content_type: z.ZodNullable<z.ZodString>;
  description: z.ZodOptional<z.ZodString>;
}> = z.object({
  id: z.int(),
  filename: z.string(),
  filesize: z.int(),
  content_type: z.string().nullable(),
  description: z.string().optional(),
});

const AttachedFiles: z.ZodArray<typeof AttachedFile> = z
  .array(AttachedFile)
  .describe(
    "With uploads: the files they attached, in the order sent, each as issue_context lists it, with id for attachments_download. Absent when it cannot be told for sure, such as when the same user attaches as many files to the issue at the same time, or when reading them back fails. The files were attached all the same, so do not send them again.",
  );

type AttachedFile = z.output<typeof AttachedFile>;

/** What the write added, as the tool result carries it beside ok. */
export const Added: z.ZodObject<{
  journal: z.ZodOptional<typeof AddedJournal>;
  attachments: z.ZodOptional<typeof AttachedFiles>;
}> = z.object({
  journal: AddedJournal.optional(),
  attachments: AttachedFiles.optional(),
});

export type Added = z.output<typeof Added>;

export const RETURNS_JOURNAL =
  "With notes, journal: {id, note} is the journal they were added in, its id for journals_update and its N in #note-N.";

export const RETURNS_ATTACHMENTS =
  "With uploads, attachments: [{id, filename, filesize, content_type, description}] are the files they attached.";

export async function writeAndReadBack(
  rm: Client,
  { access, lookups }: ToolContext,
  issue_id: number,
  sent: { notes?: string | undefined; uploads?: readonly unknown[] | undefined },
  write: () => Promise<unknown>,
): Promise<Added> {
  const notes = sent.notes?.trim() ? sent.notes : undefined;
  const files = sent.uploads?.length ?? 0;
  if ((notes === undefined && files === 0) || !allows(access, "write")) {
    await write();
    return {};
  }
  const before = await bestEffort(() => issueWith(rm, issue_id, false), undefined);
  await write();
  if (before === undefined) return {};
  return addedSince(rm, lookups, issue_id, { notes, files }, before.journals ?? []).catch(
    () => ({}),
  );
}

/**
 * Only the key's user's journals newer than every journal read before can be the write's. Of those,
 * the notes' journal holds the notes exactly as sent. The files' journal adds as many files as were
 * sent, since Redmine attaches all of them or refuses the update, and is the notes' journal or one
 * without notes: Redmine 6.1 and 7.0 split private notes into a journal of their own after the
 * changes. Each is returned only when one journal alone fits.
 */
async function addedSince(
  rm: Client,
  lookups: Lookups,
  issue_id: number,
  sent: { notes: string | undefined; files: number },
  before: readonly Journal[],
): Promise<Added> {
  const newest = Math.max(0, ...before.map((journal) => journal.id));
  const [issue, me] = await Promise.all([
    issueWith(rm, issue_id, sent.files > 0),
    lookups.currentUser(),
  ]);
  const journals = issue.journals ?? [];
  const mine = journals.filter((journal) => journal.id > newest && journal.user?.id === me.id);
  const withNotes = mine.filter((journal) => journal.notes === sent.notes);
  const notes = sent.notes !== undefined && withNotes.length === 1 ? withNotes[0] : undefined;
  const holding = mine.filter(
    (journal) =>
      sent.files > 0 &&
      filesAdded(journal).length === sent.files &&
      (journal === notes || !journal.notes?.trim()),
  );
  const files = notes !== undefined && holding.includes(notes) ? notes : only(holding);
  return {
    ...(notes === undefined
      ? {}
      : { journal: { id: notes.id, note: noteNumber(journals, notes) } }),
    ...(files === undefined ? {} : { attachments: listed(issue, files) }),
  };
}

function only<T>(items: readonly T[]): T | undefined {
  return items.length === 1 ? items[0] : undefined;
}

function filesAdded(journal: Journal): Journal["details"] {
  return journal.details.filter(
    (detail) => detail.property === "attachment" && detail.new_value !== null,
  );
}

/** The journal's files that the issue still has, in the journal's order. */
function listed(issue: Issue, journal: Journal): AttachedFile[] {
  const files = new Map((issue.attachments ?? []).map((file) => [String(file.id), file]));
  return filesAdded(journal).flatMap(({ name }) => {
    const file = files.get(name);
    if (file === undefined) return [];
    return [
      {
        id: file.id,
        filename: file.filename,
        filesize: file.filesize,
        content_type: file.content_type,
        ...(file.description ? { description: file.description } : {}),
      },
    ];
  });
}

function issueWith(rm: Client, issue_id: number, attachments: boolean): Promise<Issue> {
  return rm.issues.get({
    issue_id,
    include: attachments ? ["journals", "attachments"] : ["journals"],
  });
}
