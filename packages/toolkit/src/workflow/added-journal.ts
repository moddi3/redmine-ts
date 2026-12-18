import type { Attachment, Issue } from "@redmine-ts/sdk";
import { z } from "zod";
import { allows } from "../tools.ts";
import type { Client, ToolContext } from "../tools.ts";
import { AttachmentEntry, attachmentEntry } from "./attachment-entry.ts";
import { bestEffort } from "./define.ts";
import { invalidInput } from "./invalid-input.ts";
import { noteNumber } from "./journals.ts";
import type { Journal } from "./journals.ts";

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
  "Redmine answered success and dropped such a file because of its new filename. The server's settings block its extension, the name is over 255 characters, or no name is left once the path is removed, such as logs/.";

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

/**
 * The pattern Redmine's Attachment.find_by_token reads a token with. In Ruby, ^ and $ also match at a line
 * break, so Redmine accepts a token with a trailing newline that this refuses; attachments_upload never returns one.
 */
const TOKEN = /^(\d+)\.([0-9a-f]+)$/;

/** Redmine drops a file whose description is longer than this, counted in code points after its strip. */
const MAX_DESCRIPTION = 255;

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
  const uploads = uploadIds(sent.uploads ?? []);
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
  const journals = before !== undefined;
  if (!journals && uploads.length === 0 && !sent.readIssue) {
    return {};
  }
  const [issue, me] = await Promise.all([
    withoutFailingTheWrite(
      rm.issues.get({
        issue_id,
        include: [
          ...(journals ? (["journals"] as const) : []),
          ...(uploads.length > 0 ? (["attachments"] as const) : []),
        ],
      }),
    ),
    journals ? withoutFailingTheWrite(lookups.currentUser()) : undefined,
  ]);
  const holding =
    issue === undefined || me === undefined || before === undefined || notes === undefined
      ? undefined
      : journalsHolding(issue.journals ?? [], before, me.id, notes);
  const [added, ...more] = holding ?? [];
  return {
    ...(sent.readIssue && issue !== undefined && { issue }),
    ...(sent.readIssue && holding !== undefined && { notesFound: holding.length }),
    ...(issue !== undefined &&
      added !== undefined &&
      more.length === 0 && {
        journal: { id: added.id, note: noteNumber(issue.journals ?? [], added) },
      }),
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

export function uploadIds(
  uploads: ReadonlyArray<Upload>,
  at = (index: number, field?: string): string =>
    field === undefined ? `uploads[${index}]` : `uploads[${index}].${field}`,
): Array<number> {
  const seen = new Map<number, number>();
  return uploads.map(({ token, description }, index) => {
    if (!token) {
      throw invalidInput(
        `${at(index)} has no token, and Redmine attaches nothing for it. attachments_upload returns the reference to pass`,
      );
    }
    const digits = TOKEN.exec(token)?.[1];
    if (digits === undefined) {
      throw invalidInput(
        `${at(index, "token")} is not a token attachments_upload returns, such as 12.9f86d081884c7d65`,
      );
    }
    const id = Number(digits);
    const first = seen.get(id);
    if (first !== undefined) {
      throw invalidInput(
        `uploads[${index}] names the file of uploads[${first}], attachment ${id}, and Redmine attaches a file once`,
      );
    }
    seen.set(id, index);
    const length = Array.from(stripped(description ?? "")).length;
    if (length > MAX_DESCRIPTION) {
      throw invalidInput(
        `${at(index, "description")} is ${length} characters once Redmine strips its ends. Redmine keeps at most ${MAX_DESCRIPTION} and drops a file with a longer one. Shorten it`,
      );
    }
    return id;
  });
}

/** The text without what Ruby's String#strip removes from both ends: NUL, tab, line breaks, \v, \f and space. */
function stripped(text: string): string {
  return text.replaceAll(/^[\0\t\n\v\f\r ]+|[\0\t\n\v\f\r ]+$/g, "");
}

/** The journals added since `before` by user `me` that hold `notes`. */
function journalsHolding(
  journals: ReadonlyArray<Journal>,
  before: ReadonlyArray<Journal>,
  me: number,
  notes: string,
): Array<Journal> {
  const newest = Math.max(0, ...before.map((journal) => journal.id));
  return journals.filter(
    (journal) => journal.id > newest && journal.user?.id === me && journal.notes === notes,
  );
}

export interface WithFiles {
  attachments?: ReadonlyArray<Attachment> | undefined;
}

export function filesAttached(record: WithFiles, uploads: ReadonlyArray<number>): Added {
  const files = new Map((record.attachments ?? []).map((file) => [file.id, file]));
  const attachments: Array<AttachmentEntry> = [];
  const not_attached: Array<number> = [];
  for (const [index, id] of uploads.entries()) {
    const file = files.get(id);
    if (file === undefined) {
      not_attached.push(index);
    } else {
      attachments.push(attachmentEntry(file));
    }
  }
  return { attachments, ...(not_attached.length === 0 ? {} : { not_attached }) };
}
