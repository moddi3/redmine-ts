import { z } from "zod";
import { BY_METHOD } from "../catalog-tools.ts";
import type { ToolSpec } from "../tools.ts";
import { defineTool } from "./define.ts";
import { MAX_LISTED_PEOPLE, MAX_LOGIN_LOOKUPS, resolveIssueUpdate } from "./issue-update.ts";
import { MAX_MEMBERS } from "./lookups.ts";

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

const Name = z.string().min(1);

const Clearable = Name.nullable();

const UserId = z.int().positive();

export const proposeUpdateTool: ToolSpec = defineTool({
  name: "issues_propose_update",
  title: "Propose an issue update by name",
  description: [
    "Checks an issue update given by names. Writes nothing.",
    "Maps to ids the status, checked against the workflow; the tracker, open target version, category and assignee of the issue's project; the priority; and custom fields and their values.",
    'Takes an exact name, ignoring case and accents, or the only partial match. A person may also be an exact login, a user id, or "me"; locked users are skipped.',
    `Refuses several matches with every candidate, people with ids and logins; no match, with the valid names (at most ${MAX_LISTED_PEOPLE} members); a status outside the workflow, with the allowed ones.`,
    `It searches the first ${MAX_MEMBERS} members. Without an admin key, it reads logins only in projects of up to ${MAX_LOGIN_LOOKUPS} members, refuses one-word names in larger ones, which then take an id, and passes custom field values unchecked.`,
    "Returns {issue, diff, picks, refusals, changes, custom_fields_from, more_members}; changes holds the fields issues_update takes; send them only when refusals is empty.",
  ].join(" "),
  input: z.strictObject({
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
    subject: Name.optional().describe("Shown in the result as given."),
    notes: z.string().optional().describe("Shown in the result as given."),
  }),
  output: z.object({
    issue: z.object({ id: z.int(), subject: z.string(), project: IdName }),
    diff: z.array(
      z.union([
        z.object({ field: z.literal("subject"), from: z.string(), to: z.string() }),
        z.object({
          field: FIELD,
          custom_field: IdName.optional(),
          from: z.union([Value, z.array(Value), z.null()]),
          to: z.union([Value, z.array(Value), z.null()]),
        }),
      ]),
    ),
    picks: z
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
      .describe("The person picked for each user field."),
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
    custom_fields_from: z
      .enum(["definitions", "issue"])
      .optional()
      .describe(
        '"definitions": an admin key read the field formats and possible values, and values were matched by name. "issue": field names came from the issue, and values were not checked.',
      ),
    more_members: z
      .literal(true)
      .optional()
      .describe(
        `The project has more than ${MAX_MEMBERS} members, and only the first were searched.`,
      ),
  }),
  ...BY_METHOD.GET,
  run: async (rm, { subject, notes, ...byName }, { lookups }) => {
    const { issue, changes, diff, ...rest } = await resolveIssueUpdate(rm, lookups, byName);
    const newSubject = subject !== undefined && subject !== issue.subject;
    return {
      structured: {
        issue,
        diff: [
          ...(newSubject ? [{ field: "subject" as const, from: issue.subject, to: subject }] : []),
          ...diff,
        ],
        ...rest,
        changes: {
          ...changes,
          ...(newSubject && { subject }),
          ...(notes !== undefined && notes !== "" && { notes }),
        },
      },
    };
  },
});
