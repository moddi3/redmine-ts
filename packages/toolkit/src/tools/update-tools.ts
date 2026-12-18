import { RedmineError } from "@redmine-ts/sdk";
import type { IdName as IdNameValue, Issue } from "@redmine-ts/sdk";
import { z } from "zod";
import { BY_METHOD } from "../catalog-tools.ts";
import type { ToolSpec } from "../tools.ts";
import { AddedJournal, RETURNS_JOURNAL, writeAndReadBack } from "./added-journal.ts";
import { defineTool } from "./define.ts";
import { ToolError } from "../workflows/errors.ts";
import {
  MAX_LISTED_PEOPLE,
  MAX_LOGIN_LOOKUPS,
  resolveIssueUpdate,
} from "../workflows/issue-update.ts";
import type {
  Candidate as CandidateValue,
  FieldChange,
  FieldValue,
  Refusal as RefusalValue,
  ResolvedIssueUpdate,
} from "../workflows/issue-update.ts";
import { MAX_MEMBERS } from "../workflows/lookups.ts";

const IdName = z.object({ id: z.int(), name: z.string() });

const FIELD = z.enum([
  "status",
  "tracker",
  "priority",
  "assignee",
  "target_version",
  "category",
  "custom_field",
]);

const Value = z.object({
  id: z
    .union([z.int(), z.string()])
    .describe("What Redmine stores: a number for a built-in field, a string for a custom field."),
  name: z.string().nullable().describe("null when custom field definitions were not read."),
  login: z.string().nullable().optional().describe("Set on a person."),
});

const Candidate = z.object({
  id: z.union([z.int(), z.string()]),
  name: z.string(),
  login: z.string().nullable().optional(),
});

const About = {
  field: FIELD,
  custom_field: IdName.optional(),
  given: z.union([z.string(), z.int()]),
};

const Refusal = z.discriminatedUnion("kind", [
  z.object({ ...About, kind: z.literal("ambiguous"), candidates: z.array(Candidate) }),
  z.object({
    ...About,
    kind: z.literal("unknown"),
    valid: z.array(Candidate),
    more: z.int().optional().describe("Members left out of valid."),
  }),
  z.object({ ...About, kind: z.literal("transition_not_allowed"), allowed: z.array(Candidate) }),
  z.object({ ...About, kind: z.literal("not_multiple") }),
  z
    .object({ ...About, kind: z.literal("login_unchecked"), candidates: z.array(Candidate) })
    .describe(
      "A one-word name while the members' logins could not all be read, so it may be another member's login. candidates match it by name. Pass one's id; people_find returns ids by name.",
    ),
  z
    .object({ ...About, kind: z.literal("not_member") })
    .describe('"me" names the key\'s user, who is not a member of the project.'),
  z
    .object({ ...About, kind: z.literal("duplicate"), same_as: z.string() })
    .describe("given names the same custom field as same_as."),
]);

const Shown = z.union([z.string(), Value, z.array(Value), z.null()]);

const NotApplied = z
  .array(
    z.object({
      field: z.union([FIELD, z.literal("subject"), z.literal("notes")]),
      custom_field: IdName.optional(),
      wanted: Shown,
      actual: Shown.optional().describe("Absent for notes."),
    }),
  )
  .optional()
  .describe(
    "What Redmine left out of the update, with the value asked for and the one the issue has. notes: no new journal of the key's user holds them, as when the key's role may not add notes. Redmine drops a change the workflow forbids by the time of the write, such as a status the new tracker does not allow, or a field the key may not edit.",
  );

const IssueRef = z.object({ id: z.int(), subject: z.string(), project: IdName });

const Diff = z.array(
  z.union([
    z.object({ field: z.literal("subject"), from: z.string(), to: z.string() }),
    z.object({
      field: FIELD,
      custom_field: IdName.optional(),
      from: z.union([Value, z.array(Value), z.null()]),
      to: z.union([Value, z.array(Value), z.null()]),
    }),
  ]),
);

const Picks = z
  .array(
    z.object({
      field: z.enum(["assignee", "custom_field"]),
      custom_field: IdName.optional(),
      given: z.union([z.string(), z.int()]),
      id: z.int(),
      name: z.string(),
      login: z.string().nullable(),
      by: z
        .enum(["me", "id", "login", "name", "partial"])
        .describe('"partial": the one member whose name matched in part.'),
    }),
  )
  .describe("The person picked for each user field.");

const CustomFieldsFrom = z
  .enum(["definitions", "issue"])
  .optional()
  .describe(
    '"definitions": an admin key read the field formats and possible values, and values were matched by name. "issue": field names came from the issue, and values were not checked.',
  );

const MoreMembers = z
  .literal(true)
  .optional()
  .describe(`The project has more than ${MAX_MEMBERS} members, and only the first were searched.`);

const Name = z.string().min(1);

const Clearable = Name.nullable();

const UserId = z.int().positive();

const ByName = {
  issue_id: z.int().positive(),
  status: Name.optional().describe('A status name, such as "In Progress".'),
  tracker: Name.optional(),
  priority: Name.optional(),
  assignee: z
    .union([UserId, Name])
    .nullable()
    .optional()
    .describe("A member's name, login or user id, or \"me\" for the key's user. null unassigns."),
  target_version: Clearable.optional().describe("An open version's name. null clears it."),
  category: Clearable.optional().describe("null clears it."),
  custom_fields: z
    .record(
      z.string().min(1),
      z.union([z.string(), UserId, z.array(z.union([z.string(), UserId])), z.null()]),
    )
    .optional()
    .describe(
      'Values by field name, such as {"Severity": "Major"}. A user field takes people as assignee does. An array sets a multiple-value field. null or "" clears one.',
    ),
  subject: Name.optional(),
  notes: z.string().optional(),
};

const MATCHING: ReadonlyArray<string> = [
  "Maps to ids the status, checked against the workflow; the tracker, open target version, category and assignee of the issue's project; the priority; and custom fields and their values.",
  'Takes an exact name, ignoring case and accents, or the only partial match. A person may also be an exact login, a user id, or "me"; locked users are skipped.',
  `Refuses several matches with every candidate, people with ids and logins; no match, with the valid names (at most ${MAX_LISTED_PEOPLE} members); a status outside the workflow, with the allowed ones.`,
  `It searches the first ${MAX_MEMBERS} members. Without an admin key, it reads logins only in projects of up to ${MAX_LOGIN_LOOKUPS} members, refuses one-word names in larger ones, which then take an id, and passes custom field values unchecked.`,
];

/** The refusals that list the names to pass instead. */
const LISTING: ReadonlySet<RefusalValue["kind"]> = new Set([
  "ambiguous",
  "unknown",
  "transition_not_allowed",
]);

function refusalText(refusal: RefusalValue): string {
  const given = typeof refusal.given === "number" ? refusal.given : `"${refusal.given}"`;
  const what = `${refusal.custom_field ? `Custom field "${refusal.custom_field.name}"` : refusal.field}: ${given}`;
  switch (refusal.kind) {
    case "ambiguous":
      return `${what} matches several: ${listed(refusal.candidates)}.`;
    case "unknown":
      return `${what} matches none. Valid: ${listed(refusal.valid)}${refusal.more ? `, and ${refusal.more} more` : ""}.`;
    case "transition_not_allowed":
      return `${what} is a status the workflow does not allow. Allowed: ${listed(refusal.allowed)}.`;
    case "not_multiple":
      return `${what} gives several values to a field that takes one.`;
    case "login_unchecked":
      return `${what} is one word, and the members' logins could not all be read, so it may be another member's login. ${
        refusal.candidates.length === 0
          ? "No member's name matches it. Pass the person's id."
          : `Members whose name matches: ${listed(refusal.candidates)}. Pass one's id.`
      }`;
    case "not_member":
      return `${what} is the key's user, who is not a member of the project.`;
    case "duplicate":
      return `${what} names the same field as "${refusal.same_as}".`;
  }
}

/** A refusal of a person, which a user id can replace. */
function isPerson(refusal: RefusalValue): boolean {
  if (refusal.field === "assignee" || refusal.kind === "login_unchecked") {
    return true;
  }
  const people =
    refusal.kind === "ambiguous"
      ? refusal.candidates
      : refusal.kind === "unknown"
        ? refusal.valid
        : [];
  // A user custom field lists people by number id; other custom fields list values by string.
  return refusal.custom_field !== undefined && people.some(({ id }) => typeof id === "number");
}

function listed(candidates: ReadonlyArray<CandidateValue>): string {
  if (candidates.length === 0) {
    return "none";
  }
  return candidates
    .map(({ id, name, login }) => `"${name}" (${login ? `${login}, ` : ""}${id})`)
    .join(", ");
}

export const proposeUpdateTool: ToolSpec = defineTool({
  name: "issues_propose_update",
  title: "Propose an issue update by name",
  description: [
    "Checks an issue update given by names. Writes nothing.",
    ...MATCHING,
    "Returns {issue, diff, picks, refusals, changes, custom_fields_from, more_members}; changes holds the fields issues_update takes; send them only when refusals is empty.",
  ].join(" "),
  input: z.strictObject({
    ...ByName,
    subject: ByName.subject.describe("Shown in the result as given."),
    notes: ByName.notes.describe("Shown in the result as given."),
  }),
  output: z.object({
    issue: IssueRef,
    diff: Diff,
    picks: Picks,
    refusals: z.array(Refusal).describe("Empty when every name was resolved."),
    changes: z
      .object({
        status_id: z.int().optional(),
        tracker_id: z.int().optional(),
        priority_id: z.int().optional(),
        assigned_to_id: z.int().nullable().optional(),
        fixed_version_id: z.int().nullable().optional(),
        category_id: z.int().nullable().optional(),
        custom_fields: z
          .array(z.object({ id: z.int(), value: z.union([z.string(), z.array(z.string())]) }))
          .optional(),
        subject: z.string().optional(),
        notes: z.string().optional(),
      })
      .describe("The fields that change, as issues_update takes them."),
    custom_fields_from: CustomFieldsFrom,
    more_members: MoreMembers,
  }),
  ...BY_METHOD.GET,
  run: async (rm, { subject, notes, ...byName }, { lookups }) => ({
    structured: withText(await resolveIssueUpdate(rm, lookups, byName), subject, notes),
  }),
});

export const applyUpdateTool: ToolSpec = defineTool({
  name: "issues_apply_update",
  title: "Update an issue by name",
  description: [
    "Updates an issue given by names. It maps and checks every name as issues_propose_update does: the status against the workflow, the tracker, version, category and members of the issue's project, the priority, and custom fields and their values.",
    "Any refusal is an error that lists every refused name with its candidates or allowed values, and nothing is written.",
    "Otherwise it sends one update with the changes, subject and notes, and sends none when nothing changes.",
    "After the write it reads the issue back: diff keeps the changes Redmine applied, and not_applied lists the rest.",
    "Returns {message, ok, issue, diff, not_applied, unverified, picks, journal, custom_fields_from, more_members}.",
    RETURNS_JOURNAL,
  ].join(" "),
  input: z.strictObject({
    ...ByName,
    subject: ByName.subject.describe("The new subject."),
    notes: ByName.notes.describe("Added as a journal entry with the change."),
  }),
  output: z.object({
    message: z
      .string()
      .optional()
      .describe("Set when Redmine left out part of the update, or it could not be read back."),
    ok: z
      .boolean()
      .describe(
        "Redmine applied at least part of the update. false: it answered success but applied none of it, and not_applied lists what it left out.",
      ),
    issue: IssueRef,
    diff: Diff,
    not_applied: NotApplied,
    unverified: z
      .literal(true)
      .optional()
      .describe(
        "Reading the issue or its journals back failed, so diff lists what was sent and the notes are unchecked. Redmine answered success, so do not send the update again; issue_context shows what it holds.",
      ),
    picks: Picks,
    journal: AddedJournal.optional().describe(
      "The journal that holds the notes. Absent when no notes were sent, when not_applied names the notes, when unverified is set, and when two new journals of the key's user hold the same notes, which saved them but leaves unknown which journal is this update's.",
    ),
    custom_fields_from: CustomFieldsFrom,
    more_members: MoreMembers,
  }),
  ...BY_METHOD.PUT,
  run: async (rm, { subject, notes: givenNotes, ...byName }, context) => {
    // Redmine adds no journal for notes that are blank.
    const notes = givenNotes?.trim() ? givenNotes : undefined;
    if (context.access === "read-only") {
      throw new RedmineError(
        { kind: "access_denied", access: context.access, method: "PUT" },
        { op: "updateIssue" },
      );
    }
    const resolved = await resolveIssueUpdate(rm, context.lookups, byName);
    const { issue, refusals } = resolved;
    if (refusals.length > 0) {
      throw new ToolError(
        [
          `Nothing was changed on issue ${issue.id}.`,
          ...refusals.map(refusalText),
          ...(refusals.some(({ kind }) => LISTING.has(kind))
            ? ["Pass names from these lists."]
            : []),
          ...(refusals.some(isPerson) ? ["people_find returns the ids of people by name."] : []),
        ].join(" "),
        { kind: "names_refused", issue_id: issue.id, refusals },
      );
    }
    const { changes, diff, refusals: _none, ...rest } = withText(resolved, subject, notes);
    if (Object.keys(changes).length === 0) {
      return { structured: { ok: true as const, ...rest, diff } };
    }
    const {
      journal,
      issue: after,
      notesFound,
    } = await writeAndReadBack(rm, context, issue.id, { notes, readIssue: true }, async () => {
      await rm.issues.update({ issue_id: issue.id, ...changes });
    });
    if (after === undefined) {
      return {
        structured: {
          message: UNVERIFIED,
          ok: true as const,
          ...rest,
          diff,
          unverified: true as const,
          ...(journal && { journal }),
        },
      };
    }
    const applied = diff.filter((change) => sameValue(change.to, actualValue(after, change)));
    const notesUnchecked = notes !== undefined && notesFound === undefined;
    const not_applied: Array<NotAppliedValue> = [
      ...diff.flatMap((change) => {
        const actual = actualValue(after, change);
        return sameValue(change.to, actual)
          ? []
          : [{ field: change.field, ...customFieldOf(change), wanted: change.to, actual }];
      }),
      ...(notes !== undefined && notesFound === 0
        ? [{ field: "notes" as const, wanted: notes }]
        : []),
    ];
    const ok = applied.length > 0 || (notes !== undefined && notesFound !== 0);
    const left = not_applied.map(notAppliedText).join(", ");
    const message =
      not_applied.length === 0
        ? notesUnchecked
          ? NOTES_UNVERIFIED
          : undefined
        : ok
          ? `Saved, but Redmine did not apply: ${left}.`
          : `Redmine answered success but applied none of the update: ${left}.`;
    return {
      structured: {
        ...(message !== undefined && { message }),
        ok,
        ...rest,
        issue: { id: after.id, subject: after.subject, project: idName(after.project) },
        diff: applied,
        ...(not_applied.length > 0 && { not_applied }),
        ...(notesUnchecked && { unverified: true as const }),
        ...(journal && { journal }),
      },
    };
  },
});

const UNVERIFIED =
  "Saved, but reading the issue back failed, so diff lists what was sent, unchecked.";

const NOTES_UNVERIFIED =
  "Saved, but reading the journals back failed, so whether Redmine kept the notes is unchecked.";

interface NotAppliedValue {
  field: Change["field"] | "notes";
  custom_field?: IdNameValue;
  wanted: Shown;
  actual?: Shown;
}

type Change = FieldChange | { field: "subject"; from: string; to: string };

type Shown = string | FieldValue | Array<FieldValue> | null;

/** The value the issue holds for the field of `change`, shaped like `change.to`. */
function actualValue(issue: Issue, change: Change): Shown {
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

function sameValue(wanted: Shown, actual: Shown): boolean {
  const key = (value: Shown): string =>
    (value === null ? [] : typeof value === "string" ? [value.trim()] : [value].flat())
      .map((one) => (typeof one === "string" ? one : String(one.id)))
      .toSorted()
      .join("\n");
  return key(wanted) === key(actual);
}

function customFieldOf(change: Change): { custom_field?: IdNameValue } {
  return change.field !== "subject" && change.custom_field
    ? { custom_field: change.custom_field }
    : {};
}

function notAppliedText({ field, custom_field, actual }: NotAppliedValue): string {
  if (field === "notes" || actual === undefined) {
    return "notes (no new journal holds them)";
  }
  const values = actual === null ? [] : typeof actual === "string" ? [actual] : [actual].flat();
  const shown = values.map((one) => `"${typeof one === "string" ? one : (one.name ?? one.id)}"`);
  return `${custom_field ? `custom field "${custom_field.name}"` : field} (is ${shown.length === 0 ? "empty" : shown.join(", ")})`;
}

function idName({ id, name }: IdNameValue): IdNameValue {
  return { id, name };
}

/** Adds the subject and notes to the changes, and a new subject to the diff. */
function withText(resolved: ResolvedIssueUpdate, subject?: string, notes?: string) {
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
