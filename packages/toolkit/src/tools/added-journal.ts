import { checkUploads } from "@redmine-ts/sdk";
import type { Attachment, Issue } from "@redmine-ts/sdk";
import { z } from "zod";
import { allows } from "../tools.ts";
import type { Client, ToolContext } from "../tools.ts";
import { AttachmentEntry, attachmentEntry } from "./attachment-entry.ts";
import { bestEffort } from "../workflows/errors.ts";
import { noteNumber } from "../workflows/journals.ts";
import type { Journal } from "../workflows/journals.ts";
import type { Lookups } from "../workflows/lookups.ts";

export const AddedJournal: z.ZodObject<{ id: z.ZodInt; note: z.ZodInt }> = z
  .object({
    id: z.int().describe("The journal's id, which journals_update takes."),
    note: z.int().describe("N in the issue page's #note-N, counted as issue_context counts it."),
  })
  .describe(
    "With notes that are not blank: the journal they were added in. Absent when it cannot be told for sure, such as when the same user adds the same notes to the issue at the same time, or when reading it back fails. The notes were added all the same, so do not send them again.",
  );

export type AddedJournal = z.output<typeof AddedJournal>;

const DROPPED =
  "Redmine answered success and dropped such a file because of its new filename. Redmine's settings block its extension, the name is over 255 characters, or no name is left once the path is removed, such as logs/.";

const UNREAD =
  "The update was saved, but reading the issue's attachments back failed, so it is not known which uploads were attached. issue_context lists the files the issue has.";

export function attachedFiles(
  record: string,
  write: string,
  alsoNotAttached = "",
): z.ZodObject<{
  attachments: z.ZodOptional<z.ZodArray<typeof AttachmentEntry>>;
  not_attached: z.ZodOptional<z.ZodArray<z.ZodInt>>;
  attachments_unread: z.ZodOptional<z.ZodString>;
}> {
  return z.object({
    attachments: z
      .array(AttachmentEntry)
      .optional()
      .describe(
        `With uploads: the files on ${record} after the ${write}, one for each entry of uploads that is, in the order of uploads, each as issue_context lists it, with id for attachments_download. Redmine may change a filename, such as a:b.txt to a_b.txt.`,
      ),
    not_attached: z
      .array(z.int())
      .optional()
      .describe(
        `Indexes in uploads whose file is not on ${record} after the ${write}. ${DROPPED} The file keeps its token, so send it again without filename and Redmine attaches it under the name it was uploaded with.${alsoNotAttached ? ` ${alsoNotAttached}` : ""} Absent when every file is on ${record}.`,
      ),
    attachments_unread: z
      .string()
      .optional()
      .describe(
        `With uploads, in place of attachments and not_attached: why the result cannot say which files the ${write} attached.`,
      ),
  });
}

export const Added: z.ZodObject<{
  journal: z.ZodOptional<typeof AddedJournal>;
  attachments: z.ZodOptional<z.ZodArray<typeof AttachmentEntry>>;
  not_attached: z.ZodOptional<z.ZodArray<z.ZodInt>>;
  attachments_unread: z.ZodOptional<z.ZodString>;
}> = z.object({
  journal: AddedJournal.optional(),
  ...attachedFiles(
    "the issue",
    "update",
    "An index is also listed when someone removed the file after the update. Upload that file again if the issue still needs it.",
  ).shape,
});

export type Added = z.output<typeof Added>;

export const CreatedFiles: z.ZodObject<{
  attachments: z.ZodOptional<z.ZodArray<typeof AttachmentEntry>>;
  not_attached: z.ZodOptional<z.ZodArray<z.ZodInt>>;
}> = z.object({
  attachments: z
    .array(AttachmentEntry)
    .optional()
    .describe(
      "The issue's files, each as issue_context lists it, with id for attachments_download. With uploads, the files they attached come first, in the order of uploads, and the issue's other files follow only with include attachments. Redmine may change a filename, such as a:b.txt to a_b.txt.",
    ),
  not_attached: z
    .array(z.int())
    .optional()
    .describe(
      `Indexes in uploads whose file is not on the created issue. ${DROPPED} The file keeps its token, so send it to issues_update without filename and Redmine attaches it under the name it was uploaded with. Absent when every file is on the issue.`,
    ),
});

export const RETURNS_JOURNAL =
  "With notes, journal: {id, note} is the journal they were added in, its id for journals_update and its N in #note-N.";

export function returnsAttachments(reattachTool: string): string {
  return `With uploads, attachments lists the files they attached, in the order of uploads, and not_attached the indexes of the rest. A file Redmine dropped for its new filename attaches when sent to ${reattachTool} without filename. Each entry needs a token from attachments_upload, once, and a description of at most 255 characters.`;
}

interface Upload {
  token?: string;
  description?: string;
}

/**
 * Sends `write`, then reads the issue back to find the journal of the notes and the attached uploads.
 * With `readIssue`, it always reads the issue and returns it, unless that read fails, and with notes it
 * counts the new journals of the key's user that hold them in `notesFound`, unless a read fails.
 */
export async function writeAndReadBack(
  rm: Client,
  { access, lookups }: ToolContext,
  issue_id: number,
  sent: {
    notes?: string | undefined;
    uploads?: ReadonlyArray<Upload> | undefined;
    readIssue?: true;
  },
  write: () => Promise<void>,
): Promise<Added & { issue?: Issue; notesFound?: number }> {
  const notes = sent.notes?.trim() ? sent.notes : undefined;
  if (!allows(access, "write")) {
    await write();
    return {};
  }
  const uploads = checkUploads(sent.uploads ?? []);
  if (notes === undefined && uploads.length === 0 && !sent.readIssue) {
    await write();
    return {};
  }
  const before =
    notes === undefined
      ? undefined
      : await bestEffort(
          async () => (await rm.issues.get({ issue_id, include: ["journals"] })).journals ?? [],
          undefined,
        );
  await write();
  if (before === undefined && uploads.length === 0 && !sent.readIssue) {
    return {};
  }
  const include = uploads.length > 0 ? (["attachments"] as const) : [];
  const { issue, matching, added } =
    before === undefined || notes === undefined
      ? {
          issue: await withoutFailingTheWrite(rm.issues.get({ issue_id, include })),
          matching: undefined,
          added: undefined,
        }
      : await findOwnJournal(
          rm,
          lookups,
          issue_id,
          newestOf(before),
          (journal) => journal.notes === notes,
          include,
        );
  return {
    ...(sent.readIssue && issue !== undefined && { issue }),
    ...(sent.readIssue && matching !== undefined && { notesFound: matching.length }),
    ...(added !== undefined && { journal: { id: added.journal.id, note: added.note } }),
    ...(uploads.length === 0
      ? {}
      : issue === undefined
        ? { attachments_unread: UNREAD }
        : filesAttached(issue, uploads)),
  };
}

export function withoutFailingTheWrite<T>(read: Promise<T>): Promise<T | undefined> {
  return read.catch(() => undefined);
}

export function newestOf(journals: ReadonlyArray<Journal>): number {
  return Math.max(0, ...journals.map((journal) => journal.id));
}

export interface OwnJournal {
  /** Undefined when reading the issue back failed. */
  readonly issue: Issue | undefined;
  /** The journals of the key's user newer than `newest` that `matches` picks. Undefined when a read failed. */
  readonly matching: ReadonlyArray<Journal> | undefined;
  /** The only one of `matching`, with its N in #note-N. */
  readonly added: { readonly journal: Journal; readonly note: number } | undefined;
}

/**
 * Reads the issue back after a write to find the journal it added. A failed read leaves the result without it
 * and never fails the write, which Redmine has saved by then.
 */
export async function findOwnJournal(
  rm: Client,
  lookups: Lookups,
  issue_id: number,
  newest: number,
  matches: (journal: Journal) => boolean,
  include: ReadonlyArray<"attachments"> = [],
): Promise<OwnJournal> {
  const [issue, me] = await Promise.all([
    withoutFailingTheWrite(rm.issues.get({ issue_id, include: ["journals", ...include] })),
    withoutFailingTheWrite(lookups.currentUser()),
  ]);
  if (issue === undefined || me === undefined) {
    return { issue, matching: undefined, added: undefined };
  }
  const journals = issue.journals ?? [];
  const matching = journals.filter(
    (journal) => journal.id > newest && journal.user?.id === me.id && matches(journal),
  );
  const [only, ...more] = matching;
  return {
    issue,
    matching,
    added:
      only === undefined || more.length > 0
        ? undefined
        : { journal: only, note: noteNumber(journals, only) },
  };
}

export interface WithFiles {
  attachments?: ReadonlyArray<Attachment> | undefined;
}

export function filesAttached(
  record: WithFiles,
  uploads: ReadonlyArray<number | undefined>,
): Added {
  const files = new Map((record.attachments ?? []).map((file) => [file.id, file]));
  const attachments: Array<AttachmentEntry> = [];
  const not_attached: Array<number> = [];
  for (const [index, id] of uploads.entries()) {
    const file = id === undefined ? undefined : files.get(id);
    if (file === undefined) {
      not_attached.push(index);
    } else {
      attachments.push(attachmentEntry(file));
    }
  }
  return { attachments, ...(not_attached.length === 0 ? {} : { not_attached }) };
}
