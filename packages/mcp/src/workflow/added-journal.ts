// What a write through issues_update or issues_transition added, read back from the issue: the journal
// its notes went into, which an agent cites as #note-N or edits with journals_update, and the files its
// uploads attached. The agent learns both without reading the issue again.

import type { Issue } from "@redmine-ts/sdk";
import { z } from "zod";
import { allows } from "../tools.ts";
import type { Client, ToolContext } from "../tools.ts";
import { AttachmentEntry, attachmentEntry } from "./attachment-entry.ts";
import { bestEffort, invalidInput } from "./define.ts";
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

const UNREAD =
  "The update was saved, but reading the issue's attachments back failed, so it is not known which uploads were attached. issue_context lists the files the issue has.";

/** What issues_update added, as its result carries it beside ok. */
export const Added: z.ZodObject<{
  journal: z.ZodOptional<typeof AddedJournal>;
  attachments: z.ZodOptional<z.ZodArray<typeof AttachmentEntry>>;
  not_attached: z.ZodOptional<z.ZodArray<z.ZodInt>>;
  attachments_unread: z.ZodOptional<z.ZodString>;
}> = z.object({
  journal: AddedJournal.optional(),
  attachments: z
    .array(AttachmentEntry)
    .optional()
    .describe(
      "With uploads: the files on the issue after the update, one for each entry of uploads that is, in the order of uploads, each as issue_context lists it, with id for attachments_download. Redmine may change a filename, such as a:b.txt to a_b.txt.",
    ),
  not_attached: z
    .array(z.int())
    .optional()
    .describe(
      "Indexes in uploads whose file is not on the issue after the update. Redmine answers success and drops a file that fails a check the tool cannot make before sending, such as a filename whose extension the server's settings block: such a file keeps its token, so send it again without filename to keep the name it was uploaded with. An index is also listed when someone removed the file after the update; upload it again if it is still needed. Absent when every file is on the issue.",
    ),
  attachments_unread: z
    .string()
    .optional()
    .describe(
      "With uploads, in place of attachments and not_attached: why the result cannot say which files the update attached.",
    ),
});

export type Added = z.output<typeof Added>;

export const RETURNS_JOURNAL =
  "With notes, journal: {id, note} is the journal they were added in, its id for journals_update and its N in #note-N.";

export const RETURNS_ATTACHMENTS =
  "With uploads, attachments lists the files they attached, in the order of uploads, and not_attached the indexes of any that Redmine dropped. Each entry needs a token from attachments_upload, once.";

/**
 * The pattern Redmine's Attachment.find_by_token reads a token with. In Ruby, ^ and $ also match at a line
 * break, so Redmine accepts a token with a trailing newline that this refuses; attachments_upload never returns one.
 */
const TOKEN = /^(\d+)\.([0-9a-f]+)$/;

/** Attachment validates filename and description to this many characters, counted in code points. */
const MAX_LENGTH = 255;

interface Upload {
  token?: string;
  filename?: string;
  description?: string;
}

export async function writeAndReadBack(
  rm: Client,
  { access, lookups }: ToolContext,
  issue_id: number,
  sent: { notes?: string | undefined; uploads?: readonly Upload[] | undefined },
  write: () => Promise<unknown>,
): Promise<Added> {
  const notes = sent.notes?.trim() ? sent.notes : undefined;
  if (!allows(access, "write")) {
    await write();
    return {};
  }
  const uploads = uploadIds(sent.uploads ?? []);
  if (notes === undefined && uploads.length === 0) {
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
  if (!journals && uploads.length === 0) return {};
  // The update is saved, so no failure from here on may fail the call: a retry would write it twice.
  const [issue, me] = await Promise.all([
    rm.issues
      .get({
        issue_id,
        include: [
          ...(journals ? (["journals"] as const) : []),
          ...(uploads.length > 0 ? (["attachments"] as const) : []),
        ],
      })
      .catch(() => undefined),
    journals ? lookups.currentUser().catch(() => undefined) : undefined,
  ]);
  return {
    ...(issue === undefined || me === undefined || before === undefined
      ? {}
      : journalAdded(issue.journals ?? [], before, me.id, notes!)),
    ...(uploads.length === 0
      ? {}
      : issue === undefined
        ? { attachments_unread: UNREAD }
        : filesAttached(issue, uploads)),
  };
}

/**
 * The attachment id each upload's token carries, in the order of uploads. An entry that cannot attach
 * a file is refused before anything is sent: Redmine skips one without a token in silence, refuses a
 * token it cannot read with 422, attaches a token sent twice once, and answers success but drops a file
 * whose filename or description is too long.
 */
function uploadIds(uploads: readonly Upload[]): number[] {
  const seen = new Map<string, number>();
  return uploads.map(({ token, filename, description }, index) => {
    if (!token) {
      throw invalidInput(
        `uploads[${index}] has no token, and Redmine attaches nothing for it. attachments_upload returns the reference to pass`,
      );
    }
    const id = TOKEN.exec(token)?.[1];
    if (id === undefined) {
      throw invalidInput(
        `uploads[${index}].token is not a token attachments_upload returns, such as 12.9f86d081884c7d65`,
      );
    }
    const first = seen.get(token);
    if (first !== undefined) {
      throw invalidInput(
        `uploads[${index}] repeats the token of uploads[${first}], and Redmine attaches a file once`,
      );
    }
    seen.set(token, index);
    for (const [field, stored] of [
      ["filename", storedFilename(filename ?? "")],
      ["description", storedDescription(description ?? "")],
    ] as const) {
      const length = Array.from(stored).length;
      if (length > MAX_LENGTH) {
        throw invalidInput(
          `uploads[${index}].${field} is ${length} characters as Redmine stores it. Redmine keeps at most ${MAX_LENGTH}, and over that it answers success but drops the file. Shorten it`,
        );
      }
    }
    return Number(id);
  });
}

/**
 * The filename Redmine stores: it ignores a blank one, keeps what follows the last / or \, and replaces
 * each run of characters it does not allow with one _. 6.1 keeps the NUL that 7.0 replaces, so this
 * replaces it too, and never counts a name longer than either version stores it.
 */
function storedFilename(filename: string): string {
  if (/^[\s\u0085]*$/.test(filename)) return "";
  return filename.replace(/^[\s\S]*[\\/]/, "").replace(/[/?%*:|"'<>\n\r\0]+/g, "_");
}

/** The description Redmine stores, with Ruby's strip: blanks and NULs trimmed at both ends. */
function storedDescription(description: string): string {
  return description.replace(/^[\0\t\n\v\f\r ]+|[\0\t\n\v\f\r ]+$/g, "");
}

/** Only the key's user's journal that is newer than every journal read before and holds the notes as sent. */
function journalAdded(
  journals: readonly Journal[],
  before: readonly Journal[],
  me: number,
  notes: string,
): Added {
  const newest = Math.max(0, ...before.map((journal) => journal.id));
  const added = journals.filter(
    (journal) => journal.id > newest && journal.user?.id === me && journal.notes === notes,
  );
  return added.length === 1
    ? { journal: { id: added[0]!.id, note: noteNumber(journals, added[0]!) } }
    : {};
}

function filesAttached(issue: Issue, uploads: readonly number[]): Added {
  const files = new Map((issue.attachments ?? []).map((file) => [file.id, file]));
  const attachments: AttachmentEntry[] = [];
  const not_attached: number[] = [];
  for (const [index, id] of uploads.entries()) {
    const file = files.get(id);
    if (file === undefined) not_attached.push(index);
    else attachments.push(attachmentEntry(file));
  }
  return { attachments, ...(not_attached.length === 0 ? {} : { not_attached }) };
}
