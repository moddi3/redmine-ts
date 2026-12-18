import { checkUploads } from "@redmine-ts/sdk";
import type { Attachment, Issue } from "@redmine-ts/sdk";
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
  /** With `seen`, what the journals held after the write. Absent when reading them back failed. */
  readonly journals?: JournalsAfterWrite;
}

/** The journals after a write whose check named the newest journal the caller had seen. */
export interface JournalsAfterWrite {
  /** The highest journal id after the write, for the next write's check. */
  readonly newest: number;
  /**
   * The journals above the one the caller had seen, other than this write's own, ascending by id, such as one
   * added between the check and the write.
   */
  readonly unseen: Array<Journal>;
}

interface Upload {
  token?: string;
  description?: string;
}

/**
 * Sends `write`, then reads the issue back to find the journal of the notes and the attached uploads. With
 * `readIssue`, it reads the issue even when the write sends neither. With `seen`, the id of the newest journal
 * that the write's check found, it also reports the journals above it that are not this write's. A failed read
 * leaves its part out of the result and never fails the write, which Redmine has saved by then.
 */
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
  write: () => Promise<void>,
): Promise<ReadBack> {
  // Redmine adds no journal for notes that are blank.
  const notes = sent.notes?.trim() ? sent.notes : undefined;
  const uploads = checkUploads(sent.uploads ?? []);
  const { seen } = sent;
  if (notes === undefined && uploads.length === 0 && !sent.readIssue && seen === undefined) {
    await write();
    return {};
  }
  // The check found no visible journal above `seen`, so any journal of this user above it is this write's.
  const before =
    seen ??
    (notes === undefined
      ? undefined
      : await bestEffort(
          async () =>
            newestOf((await rm.issues.get({ issue_id, include: ["journals"] })).journals ?? []),
          undefined,
        ));
  await write();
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

/** The journals of `issue`, read after a write, above `seen` and other than `own`, the write's own journal. */
export function journalsAfterWrite(
  issue: Issue,
  seen: number,
  own: Journal | undefined,
): JournalsAfterWrite {
  const journals = issue.journals ?? [];
  return {
    newest: newestOf(journals),
    unseen: journals
      .filter((journal) => journal.id > seen && journal.id !== own?.id)
      .toSorted((a, b) => a.id - b.id),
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
