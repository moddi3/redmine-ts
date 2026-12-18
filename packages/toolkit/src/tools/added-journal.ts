import { z } from "zod";
import { AttachmentEntry, attachmentEntry } from "./attachment-entry.ts";
import type { Assert, Equals } from "./define.ts";
import type {
  AddedJournal as AddedJournalValue,
  ReadBack,
  UploadsAttached,
} from "../workflows/read-back.ts";

export const AddedJournal: z.ZodObject<{ id: z.ZodInt; note: z.ZodInt }> = z
  .object({
    id: z.int().describe("The journal's id, which journals_update takes."),
    note: z.int().describe("N in the issue page's #note-N, counted as issue_context counts it."),
  })
  .describe(
    "With notes that are not blank: the journal they were added in. Absent when it cannot be told for sure, such as when the same user adds the same notes to the issue at the same time, or when reading it back fails. The notes were added all the same, so do not send them again.",
  );

export type AddedJournal = z.output<typeof AddedJournal>;

/** Fails to compile when `AddedJournal` and the /workflows type of the same name drift apart. */
declare const _mirrors: [Assert<Equals<AddedJournal, AddedJournalValue>>];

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

export function addedResult({ journal, files }: ReadBack): Added {
  return {
    ...(journal !== undefined && { journal }),
    ...(files === "unread"
      ? { attachments_unread: UNREAD }
      : files === undefined
        ? {}
        : attachedResult(files)),
  };
}

interface AttachedResult {
  attachments: Array<AttachmentEntry>;
  not_attached?: Array<number>;
}

export function attachedResult({ attached, not_attached }: UploadsAttached): AttachedResult {
  return {
    attachments: attached.map(attachmentEntry),
    ...(not_attached.length === 0 ? {} : { not_attached }),
  };
}
