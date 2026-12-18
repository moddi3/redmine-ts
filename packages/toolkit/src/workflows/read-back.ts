import { checkUploads } from "@redmine-ts/sdk";
import type { Attachment, Issue, JournalProof } from "@redmine-ts/sdk";
import type { Client } from "../tools.ts";
import { bestEffort } from "./errors.ts";
import { noteNumber } from "./journals.ts";
import type { Journal } from "./journals.ts";
import type { Lookups } from "./lookups.ts";

/** The journal a write added: its id and its N in the issue page's #note-N. */
export interface AddedJournal {
  readonly id: number;
  readonly note: number;
}

export interface WithFiles {
  attachments?: ReadonlyArray<Attachment> | undefined;
}

/** Which uploads a write attached to a record. */
export interface UploadsAttached {
  /** The record's file for each upload on it, in the order of the uploads. */
  readonly attached: Array<Attachment>;
  /**
   * The indexes of the uploads whose file is not on the record, such as one Redmine dropped for its new
   * filename, or one someone removed after the write.
   */
  readonly not_attached: Array<number>;
}

/** What reading the issue back after a write found. */
export interface ReadBack {
  /** The issue after the write. Absent when that read failed, or when nothing needed it. */
  readonly issue?: Issue;
  /** With notes, the journal that holds them. Absent when the journals could not tell it for sure. */
  readonly journal?: AddedJournal;
  /** With notes, how many new journals of the key's user hold them. Absent when a read failed. */
  readonly notesFound?: number;
  /** With uploads, which were attached. "unread" when reading the issue back failed. */
  readonly files?: UploadsAttached | "unread";
  readonly journals?: JournalsAfterWrite;
}

/** The journals of an issue after a write checked against the newest journal the caller read. */
export interface JournalsAfterWrite {
  /** The highest journal id after the write. */
  readonly newest_journal_id: number;
  /**
   * The journals above the id the caller read other than the write's own, ascending by id, such as one added
   * since the check. Empty when there are none.
   */
  readonly unseen: Array<Journal>;
}

interface Upload {
  token?: string;
  description?: string;
}

export async function writeAndReadBack(
  rm: Client,
  lookups: Lookups,
  issue_id: number,
  sent: {
    notes?: string | undefined;
    uploads?: ReadonlyArray<Upload> | undefined;
    readIssue?: true;
    seen?: number | undefined;
  },
  write: (expect: JournalProof | undefined) => Promise<void>,
): Promise<ReadBack> {
  // Redmine adds no journal for notes that are blank.
  const notes = sent.notes?.trim() ? sent.notes : undefined;
  const uploads = checkUploads(sent.uploads ?? []);
  const { seen } = sent;
  if (notes === undefined && uploads.length === 0 && !sent.readIssue && seen === undefined) {
    await write(undefined);
    return {};
  }
  const before =
    seen === undefined
      ? await readNewestThenWrite(rm, issue_id, notes !== undefined, write)
      : await writeExpectingNewest(write, seen);
  if (before === undefined && uploads.length === 0 && !sent.readIssue) {
    return {};
  }
  const include = uploads.length > 0 ? (["attachments"] as const) : [];
  const { issue, matching, added } =
    before === undefined
      ? {
          issue: await withoutFailingTheWrite(rm.issues.get({ issue_id, include })),
          matching: undefined,
          added: undefined,
        }
      : await findOwnJournal(
          rm,
          lookups,
          issue_id,
          before,
          (journal) => notes === undefined || journal.notes === notes,
          include,
        );
  return {
    ...(issue !== undefined && { issue }),
    ...(notes !== undefined && matching !== undefined && { notesFound: matching.length }),
    ...(notes !== undefined &&
      added !== undefined && { journal: { id: added.journal.id, note: added.note } }),
    ...(uploads.length > 0 && {
      files: issue === undefined ? ("unread" as const) : filesAttached(issue, uploads),
    }),
    ...(seen !== undefined &&
      issue !== undefined && { journals: journalsAfterWrite(issue, seen, added?.journal) }),
  };
}

async function readNewestThenWrite(
  rm: Client,
  issue_id: number,
  forNotes: boolean,
  write: (expect: undefined) => Promise<void>,
): Promise<number | undefined> {
  const newest = forNotes
    ? await bestEffort(
        async () =>
          newestOf((await rm.issues.get({ issue_id, include: ["journals"] })).journals ?? []),
        undefined,
      )
    : undefined;
  await write(undefined);
  return newest;
}

async function writeExpectingNewest(
  write: (expect: JournalProof) => Promise<void>,
  newest: number,
): Promise<number> {
  await write({ last_journal_id: newest });
  return newest;
}

export function journalsAfterWrite(
  issue: Issue,
  seen: number,
  own: Journal | undefined,
): JournalsAfterWrite {
  const journals = issue.journals ?? [];
  const split = own === undefined ? undefined : splitFrom(journals, seen, own);
  return {
    newest_journal_id: newestOf(journals),
    unseen: journals
      .filter((journal) => journal.id > seen && journal.id !== own?.id && journal.id !== split?.id)
      .toSorted((a, b) => a.id - b.id),
  };
}

/**
 * Redmine saves the field changes of a write with private notes as a journal of their own, just before the
 * notes, and gives the notes its `created_on`.
 */
function splitFrom(
  journals: ReadonlyArray<Journal>,
  seen: number,
  notes: Journal,
): Journal | undefined {
  if (!notes.private_notes) {
    return undefined;
  }
  return journals
    .toSorted((a, b) => a.id - b.id)
    .findLast(
      (journal) =>
        journal.id > seen &&
        journal.id < notes.id &&
        journal.user?.id === notes.user?.id &&
        !journal.notes &&
        journal.created_on === notes.created_on,
    );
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

/** Matches the attachment ids that `checkUploads` returned against the files of `record`. */
export function filesAttached(
  record: WithFiles,
  uploads: ReadonlyArray<number | undefined>,
): UploadsAttached {
  const files = new Map((record.attachments ?? []).map((file) => [file.id, file]));
  const attached: Array<Attachment> = [];
  const not_attached: Array<number> = [];
  for (const [index, id] of uploads.entries()) {
    const file = id === undefined ? undefined : files.get(id);
    if (file === undefined) {
      not_attached.push(index);
    } else {
      attached.push(file);
    }
  }
  return { attached, not_attached };
}
