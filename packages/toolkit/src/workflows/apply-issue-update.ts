import type { IdName, Issue, Journal } from "@redmine-ts/sdk";
import type { Client } from "../tools.ts";
import { resolveIssueUpdate } from "./issue-update.ts";
import type {
  FieldChange,
  FieldValue,
  IssueChanges,
  IssueUpdateByName,
  Refusal,
  ResolvedIssueUpdate,
} from "./issue-update.ts";
import type { Lookups } from "./lookups.ts";
import { writeAndReadBack } from "./read-back.ts";
import type { AddedJournal } from "./read-back.ts";

export interface IssueUpdateToApply extends IssueUpdateByName {
  readonly subject?: string;
  /** Added as a journal entry with the change. Blank notes add no journal, so they are not sent. */
  readonly notes?: string;
  /**
   * The id of the newest journal of the issue that the caller read, or 0 for none. With it, the update is sent
   * as `rm.issues.update` with `expect: { last_journal_id }`, so a visible journal above it, or an id that names
   * no visible journal, rejects with the SDK's `conflict` with `reason`, and nothing is sent.
   */
  readonly seen_journal_id?: number;
}

export interface SubjectChange {
  readonly field: "subject";
  readonly from: string;
  readonly to: string;
}

export type IssueChange = FieldChange | SubjectChange;

/** A value as a change shows it: the subject's text, one value, the values of a multiple-value field, or null. */
export type ChangeValue = string | FieldValue | Array<FieldValue> | null;

/** What `rm.issues.update` was sent. */
export interface SentIssueChanges extends IssueChanges {
  subject?: string;
  notes?: string;
}

/** A change Redmine answered success to and left out. */
export type NotApplied =
  | {
      readonly field: IssueChange["field"];
      readonly custom_field?: IdName;
      readonly wanted: ChangeValue;
      /** The value the issue holds after the write. */
      readonly actual: ChangeValue;
    }
  /** No new journal of the key's user holds the notes, as when the key's role may not add notes. */
  | { readonly field: "notes"; readonly wanted: string };

type Named = Pick<ResolvedIssueUpdate, "issue" | "picks" | "custom_fields_from" | "more_members">;

/** A name was refused, so nothing was sent. */
export interface RefusedIssueUpdate extends Named {
  readonly outcome: "refused";
  readonly refusals: Array<Refusal>;
}

/** Every name was resolved, and nothing changes, so nothing was sent. */
export interface UnchangedIssueUpdate extends Named {
  readonly outcome: "unchanged";
}

export interface WrittenIssueUpdate extends Named {
  readonly outcome: "written";
  readonly changes: SentIssueChanges;
  /** The changes Redmine applied, as read back. With `unverified` "issue", every change sent. */
  readonly diff: Array<IssueChange>;
  /** Empty when Redmine applied the whole update, or with `unverified` "issue". */
  readonly not_applied: Array<NotApplied>;
  /**
   * With notes, the journal that holds them. Absent when `not_applied` names the notes, with `unverified`, and
   * when two new journals of the key's user hold the same notes, which leaves unknown which one is this update's.
   */
  readonly journal?: AddedJournal;
  /**
   * Redmine answered success, but a read after the write failed. "issue": the issue, so `diff` lists what was
   * sent and `issue` is as read before the write. "notes": the journals, so whether Redmine kept the notes is
   * unchecked.
   */
  readonly unverified?: "issue" | "notes";
  /** With `seen_journal_id`, the highest journal id after the write. Absent when the issue could not be read back. */
  readonly seen_journal_id?: number;
  /**
   * With `seen_journal_id`, the journals above it other than this update's, ascending by id, such as one added
   * between the check and the write. Empty when there are none.
   */
  readonly unseen_after_write?: Array<Journal>;
}

export type AppliedIssueUpdate = RefusedIssueUpdate | UnchangedIssueUpdate | WrittenIssueUpdate;

/**
 * Resolves an issue update given by names as `resolveIssueUpdate` does, and sends nothing when it refuses a
 * name or nothing changes. Otherwise it sends one update, then reads the issue back to tell which changes
 * Redmine applied and which journal holds the notes. With `seen_journal_id`, it rejects with the SDK's
 * `conflict` with `reason`, and sends nothing, when the issue has journals the caller has not seen.
 */
export async function applyIssueUpdate(
  rm: Client,
  lookups: Lookups,
  update: IssueUpdateToApply,
): Promise<AppliedIssueUpdate> {
  const { subject, notes: given, seen_journal_id: seen, ...byName } = update;
  const notes = given?.trim() ? given : undefined;
  const resolved = await resolveIssueUpdate(rm, lookups, byName);
  const { changes: _changes, diff: _diff, refusals, ...named } = resolved;
  if (refusals.length > 0) {
    return { outcome: "refused", ...named, refusals };
  }
  const { changes, diff } = withText(resolved, subject, notes);
  if (Object.keys(changes).length === 0) {
    return { outcome: "unchanged", ...named };
  }
  const issue_id = named.issue.id;
  const {
    issue: after,
    journal,
    notesFound,
    journals,
  } = await writeAndReadBack(
    rm,
    lookups,
    issue_id,
    { notes, readIssue: true, seen },
    async (expect) => {
      await rm.issues.update({
        issue_id,
        ...changes,
        ...(expect !== undefined && { expect }),
      });
    },
  );
  if (after === undefined) {
    return { outcome: "written", ...named, changes, diff, not_applied: [], unverified: "issue" };
  }
  const not_applied: Array<NotApplied> = [
    ...diff.flatMap((change): Array<NotApplied> => {
      const actual = actualValue(after, change);
      return sameValue(change.to, actual)
        ? []
        : [{ field: change.field, ...customFieldOf(change), wanted: change.to, actual }];
    }),
    ...(notes !== undefined && notesFound === 0
      ? [{ field: "notes" as const, wanted: notes }]
      : []),
  ];
  return {
    outcome: "written",
    ...named,
    issue: { id: after.id, subject: after.subject, project: idName(after.project) },
    changes,
    diff: diff.filter((change) => sameValue(change.to, actualValue(after, change))),
    not_applied,
    ...(journal && { journal }),
    ...(notes !== undefined && notesFound === undefined && { unverified: "notes" as const }),
    ...(journals !== undefined && {
      seen_journal_id: journals.newest,
      unseen_after_write: journals.unseen,
    }),
  };
}

/** Adds the subject and notes to the changes, and a new subject to the diff. */
export function withText(
  resolved: ResolvedIssueUpdate,
  subject?: string,
  notes?: string,
): Omit<ResolvedIssueUpdate, "changes" | "diff"> & {
  changes: SentIssueChanges;
  diff: Array<IssueChange>;
} {
  const { issue, changes, diff } = resolved;
  const newSubject = subject !== undefined && subject !== issue.subject;
  return {
    ...resolved,
    diff: [
      ...(newSubject ? [{ field: "subject" as const, from: issue.subject, to: subject }] : []),
      ...diff,
    ],
    changes: {
      ...changes,
      ...(newSubject && { subject }),
      ...(notes?.trim() && { notes }),
    },
  };
}

/** The value the issue holds for the field of `change`, shaped like `change.to`. */
function actualValue(issue: Issue, change: IssueChange): ChangeValue {
  switch (change.field) {
    case "subject":
      return issue.subject;
    case "status":
      return idName(issue.status);
    case "tracker":
      return idName(issue.tracker);
    case "priority":
      return idName(issue.priority);
    case "assignee":
      return issue.assigned_to ? idName(issue.assigned_to) : null;
    case "target_version":
      return issue.fixed_version ? idName(issue.fixed_version) : null;
    case "category":
      return issue.category ? idName(issue.category) : null;
    case "custom_field": {
      const value = issue.custom_fields?.find(({ id }) => id === change.custom_field?.id)?.value;
      const known = [change.from, change.to].flat().flatMap((one) => (one === null ? [] : [one]));
      const shown = (value === null || value === undefined ? [] : [value].flat())
        .filter((id) => id !== "")
        .map((id) => ({ id, name: known.find((one) => String(one.id) === id)?.name ?? null }));
      return Array.isArray(change.to) ? shown : (shown[0] ?? null);
    }
  }
}

function sameValue(wanted: ChangeValue, actual: ChangeValue): boolean {
  const key = (value: ChangeValue): string =>
    (value === null ? [] : typeof value === "string" ? [value.trim()] : [value].flat())
      .map((one) => (typeof one === "string" ? one : String(one.id)))
      .toSorted()
      .join("\n");
  return key(wanted) === key(actual);
}

function customFieldOf(change: IssueChange): { custom_field?: IdName } {
  return change.field !== "subject" && change.custom_field
    ? { custom_field: change.custom_field }
    : {};
}

function idName({ id, name }: IdName): IdName {
  return { id, name };
}
