// reference_data: the names an agent maps to ids before it writes, in one call instead of six list
// tools. The global lists come from the server's lookups; a project's lists are read fresh.

import { RedmineError } from "@redmine-ts/sdk";
import type { CustomField } from "@redmine-ts/sdk";
import { z } from "zod";
import { BY_METHOD } from "../catalog-tools.ts";
import { fittingCount } from "../result-budget.ts";
import type { ResultBudget } from "../result-budget.ts";
import type { Client, ToolSpec } from "../tools.ts";
import { defineTool } from "./define.ts";
import { LOOKUP_TTL_MS, MAX_MEMBERS, projectMembers } from "./lookups.ts";
import type { Lookups } from "./lookups.ts";

const IdName = z.object({ id: z.int(), name: z.string() });

const ReferenceDataSchema = z.object({
  statuses: z.array(z.object({ id: z.int(), name: z.string(), is_closed: z.boolean() })),
  trackers: z.array(z.object({ id: z.int(), name: z.string(), default_status: IdName.nullable() })),
  priorities: z.array(z.object({ id: z.int(), name: z.string(), is_default: z.boolean() })),
  time_entry_activities: z.array(
    z.object({ id: z.int(), name: z.string(), is_default: z.boolean(), active: z.boolean() }),
  ),
  current_user: z
    .object({ id: z.int(), login: z.string(), name: z.string(), admin: z.boolean() })
    .describe("The user this API key acts as."),
  custom_fields: z
    .array(
      z.object({
        id: z.int(),
        name: z.string(),
        customized_type: z.string().nullable(),
        field_format: z.string(),
        is_required: z.boolean(),
        multiple: z.boolean(),
        possible_values: z
          .array(z.union([z.string(), z.object({ value: z.string(), label: z.string() })]))
          .optional()
          .describe(
            "The value to send, or {value, label} where Redmine shows another label, such as an enumeration field's id and name.",
          ),
      }),
    )
    .nullable()
    .describe("Every custom field definition, or null when the key is not an admin's."),
  custom_fields_note: z.string().optional().describe("Why custom_fields is null."),
  custom_fields_omitted: z
    .int()
    .optional()
    .describe(
      "How many custom fields were left out to fit the result budget. A field too large to fit is skipped and the fields after it kept. custom_fields_list returns all.",
    ),
  project: z
    .object({
      id: z.int(),
      identifier: z.string(),
      name: z.string(),
      trackers: z.array(IdName),
      issue_categories: z.array(IdName),
      issue_categories_omitted: z
        .int()
        .optional()
        .describe(
          "How many categories were left out to fit the result budget. issue_categories_list returns all.",
        ),
      versions: z
        .array(z.object({ id: z.int(), name: z.string(), status: z.string() }))
        .nullable()
        .describe(
          "The open versions, the only ones Redmine takes as an issue's target version, or every version with all_versions, in Redmine's order, oldest first. Cut to the newest to fit the result budget. Null when the key may not read them, with the reason in unavailable.",
        ),
      versions_not_open: z
        .int()
        .optional()
        .describe(
          "How many closed and locked versions are left out without all_versions. Absent with all_versions or when versions is null.",
        ),
      versions_omitted: z
        .int()
        .optional()
        .describe(
          "How many versions that versions would hold were left out to fit the result budget. versions_list returns all.",
        ),
      members: z
        .array(
          z.object({
            type: z.enum(["user", "group"]),
            id: z.int(),
            name: z.string(),
            roles: z.array(z.string()),
          }),
        )
        .nullable()
        .describe(
          `Every member, or null: when they do not fit the result budget, when the project has more than ${MAX_MEMBERS}, or when the key may not read them, with the reason in unavailable.`,
        ),
      members_total: z
        .int()
        .optional()
        .describe("How many members the project has, when members is null for its size."),
      members_note: z
        .string()
        .optional()
        .describe("Why members is null for its size, and the calls that return members."),
      issue_custom_fields: z.array(IdName),
      issue_custom_fields_omitted: z
        .int()
        .optional()
        .describe(
          'How many issue custom fields were left out to fit the result budget. projects_get with include ["issue_custom_fields"] returns all.',
        ),
      enabled_modules: z.array(z.string()),
      unavailable: z
        .array(z.string())
        .optional()
        .describe("What the key could not read, and why. A list it cannot read is null."),
    })
    .optional()
    .describe("Present with project_id."),
});

export const referenceDataTool: ToolSpec = defineTool({
  name: "reference_data",
  title: "Get reference data",
  description: [
    "Maps names to ids in one call: issue statuses, trackers with their default status, priorities, time entry activities, the current user, and custom fields for an admin key.",
    "With project_id, also the project's trackers, categories, open versions (all_versions adds the rest), members with roles, issue custom fields and modules.",
    `members is all or null (over ${MAX_MEMBERS}, or cut for the budget) with members_total; memberships_list returns all with roles, people_find finds one by name.`,
    "Over the result budget each list drops to a count, then takes back what fits, smallest first: whole, else as many as fit (newest versions); members whole or not. Rest: custom_fields_list, versions_list, issue_categories_list, projects_get.",
    `Global lists are cached for ${LOOKUP_TTL_MS / 60_000} minutes.`,
    "Returns {statuses, trackers, priorities, time_entry_activities, current_user, custom_fields, custom_fields_note, custom_fields_omitted, project}; project adds versions_not_open, members_total, members_note, unavailable and each list's _omitted.",
  ].join(" "),
  input: z.strictObject({
    project_id: z
      .union([z.int().positive(), z.string().min(1)])
      .optional()
      .describe('The project\'s id or identifier, such as 3 or "web".'),
    all_versions: z
      .boolean()
      .default(false)
      .describe(
        "Also return the project's closed and locked versions, which Redmine refuses as an issue's target version.",
      ),
  }),
  output: ReferenceDataSchema,
  ...BY_METHOD.GET,
  budgeted: true,
  run: async (rm, { project_id, all_versions }, { lookups, budget }) => {
    const [statuses, trackers, priorities, activities, user] = await Promise.all([
      lookups.statuses(),
      lookups.trackers(),
      lookups.priorities(),
      lookups.activities(),
      lookups.currentUser(),
    ]);
    const admin = user.admin ?? false;
    const fields = await customFields(lookups, admin);
    const scoped =
      project_id === undefined ? undefined : await projectData(rm, project_id, all_versions);
    const data: Output = {
      statuses: statuses.map(({ id, name, is_closed }) => ({ id, name, is_closed })),
      trackers: trackers.map(({ id, name, default_status }) => ({
        id,
        name,
        default_status: default_status
          ? { id: default_status.id, name: default_status.name }
          : null,
      })),
      priorities: priorities.map(({ id, name, is_default }) => ({ id, name, is_default })),
      time_entry_activities: activities.map(({ id, name, is_default, active }) => ({
        id,
        name,
        is_default,
        active,
      })),
      current_user: {
        id: user.id,
        login: user.login,
        name: `${user.firstname} ${user.lastname}`.trim(),
        admin,
      },
      ...fields,
      ...(scoped && { project: scoped }),
    };
    return { structured: inSchemaOrder(fit(data, budget)) };
  },
});

type Output = z.output<typeof ReferenceDataSchema>;
type Member = NonNullable<NonNullable<Output["project"]>["members"]>[number];

async function customFields(
  lookups: Lookups,
  admin: boolean,
): Promise<Pick<Output, "custom_fields" | "custom_fields_note">> {
  if (!admin) {
    return {
      custom_fields: null,
      custom_fields_note:
        "Custom field definitions need an admin API key. With project_id, project.issue_custom_fields names the project's issue custom fields.",
    };
  }
  try {
    return { custom_fields: (await lookups.customFields()).map(customField) };
  } catch (error) {
    if (!(error instanceof RedmineError)) throw error;
    return { custom_fields: null, custom_fields_note: `Redmine refused them: ${error.message}` };
  }
}

function customField(field: CustomField): NonNullable<Output["custom_fields"]>[number] {
  const values = field.possible_values?.flatMap(({ value, label }) =>
    value === undefined ? [] : [label === undefined || label === value ? value : { value, label }],
  );
  return {
    id: field.id,
    name: field.name,
    customized_type: field.customized_type ?? null,
    field_format: field.field_format,
    is_required: field.is_required,
    multiple: field.multiple,
    ...(values === undefined ? {} : { possible_values: values }),
  };
}

async function projectData(
  rm: Client,
  project_id: number | string,
  allVersions: boolean,
): Promise<Project> {
  const project = await rm.projects.get({
    project_id,
    include: ["trackers", "issue_categories", "enabled_modules", "issue_custom_fields"],
  });
  const unavailable: string[] = [];
  // Reading members or versions can need permissions viewing the project does not.
  const optional = async <T>(what: string, load: () => Promise<T>): Promise<T | null> => {
    try {
      return await load();
    } catch (error) {
      if (!(error instanceof RedmineError)) throw error;
      unavailable.push(`${what}: ${error.message}`);
      return null;
    }
  };
  const [versions, members] = await Promise.all([
    optional("versions", async () => await rm.versions.list({ project_id: project.id }).all()),
    optional("members", async () => await projectMembers(rm, project.id)),
  ]);
  // Redmine refuses a closed or locked version as an issue's target version.
  const listed = versions?.filter((version) => allVersions || version.status === "open");
  const pairs = (list: readonly { id: number; name: string }[] | undefined) =>
    (list ?? []).map(({ id, name }) => ({ id, name }));
  return {
    id: project.id,
    identifier: project.identifier,
    name: project.name,
    trackers: pairs(project.trackers),
    issue_categories: pairs(project.issue_categories),
    versions: listed?.map(({ id, name, status }) => ({ id, name, status })) ?? null,
    ...(versions && !allVersions && { versions_not_open: versions.length - listed!.length }),
    ...memberFields(members),
    issue_custom_fields: pairs(project.issue_custom_fields),
    enabled_modules: (project.enabled_modules ?? []).map(({ name }) => name),
    ...(unavailable.length === 0 ? {} : { unavailable }),
  };
}

const MEMBER_CALLS =
  "memberships_list returns every member and group with roles; people_find finds a person by name";

/** The member fields: every member, or none with the total when Redmine would not return them whole. */
function memberFields(
  read: Awaited<ReturnType<typeof projectMembers>> | null,
): Pick<Project, "members" | "members_total" | "members_note"> {
  if (read === null) return { members: null };
  if (read.more) {
    return {
      members: null,
      members_total: read.total,
      members_note: `More than ${MAX_MEMBERS} members, more than this tool reads. ${MEMBER_CALLS}, among the first ${MAX_MEMBERS} only.`,
    };
  }
  return {
    members: read.members.flatMap(({ user, group, roles }): Member[] => {
      const names = roles.map((role) => role.name);
      if (user) return [{ type: "user", id: user.id, name: user.name, roles: names }];
      if (group) return [{ type: "group", id: group.id, name: group.name, roles: names }];
      return [];
    }),
  };
}

type Project = NonNullable<Output["project"]>;

/**
 * A list that can be cut over the budget. `emptied` is the result with no entries in the list, which
 * measures the bytes they add. `least` is the list at its least: the members as their count and note,
 * any other list as none with a count of the rest. `takeBack` gives a list at its least the entries of
 * `whole` that fit the budget beside the rest of `data`: all of them without a count when they fit,
 * otherwise as many as fit, or none, which returns `data`. The members come back whole or not at all.
 */
interface List {
  emptied(data: Output): Output;
  least(data: Output): Output;
  takeBack(data: Output, whole: Output, budget: ResultBudget): Output;
}

const fits = (data: Output, budget: ResultBudget) => budget.size(data) <= budget.bytes;

const inProject = (data: Output, change: (project: Project) => Partial<Project>): Output =>
  data.project ? { ...data, project: { ...data.project, ...change(data.project) } } : data;

/** `data` with `change` in its project and the counts in `drop` left out. */
const restore = (data: Output, change: Partial<Project>, drop: readonly string[]): Output => {
  const project: Record<string, unknown> = { ...data.project, ...change };
  for (const key of drop) delete project[key];
  return { ...data, project: project as Project };
};

const TOP_KEYS = Object.keys(ReferenceDataSchema.shape);
const PROJECT_KEYS = Object.keys(ReferenceDataSchema.shape.project.unwrap().shape);

const ordered = <T extends object>(value: T, keys: readonly string[]): T =>
  Object.fromEntries(
    keys.filter((key) => key in value).map((key) => [key, value[key as keyof T]]),
  ) as T;

/** `data` with its keys and its project's keys in the output schema's order, each count beside its list. */
const inSchemaOrder = (data: Output): Output => {
  const result = ordered(data, TOP_KEYS);
  return result.project ? { ...result, project: ordered(result.project, PROJECT_KEYS) } : result;
};

type Entries = readonly { id: number; name: string }[];

/** A project list that keeps the entries `pick` chooses, with a count of the rest in `<key>_omitted`. */
function projectList(
  key: "versions" | "issue_categories" | "issue_custom_fields",
  pick: (entries: Entries, count: number) => Entries,
): List {
  const omitted = `${key}_omitted`;
  const build = (data: Output, entries: Entries, count: number) =>
    inProject(data, () => ({ [key]: pick(entries, count), [omitted]: entries.length - count }));
  return {
    emptied: (data) =>
      data.project?.[key]?.length ? inProject(data, () => ({ [key]: [] })) : data,
    least: (data) => {
      const entries = data.project?.[key];
      return entries?.length ? build(data, entries, 0) : data;
    },
    takeBack: (data, whole, budget) => {
      const entries = whole.project![key]!;
      const all = restore(data, { [key]: entries }, [omitted]);
      if (fits(all, budget)) return all;
      const count = fittingCount(budget, entries.length, (count) => build(data, entries, count));
      return fits(build(data, entries, count), budget) ? build(data, entries, count) : data;
    },
  };
}

type Fields = NonNullable<Output["custom_fields"]>;

const withFields = (data: Output, kept: Fields, all: number): Output => ({
  ...data,
  custom_fields: kept,
  custom_fields_omitted: all - kept.length,
});

/** The lists that can be cut. A tie in size goes to the earlier one, so members come back first. */
const LISTS: readonly List[] = [
  {
    // Part of a member list cannot answer a name, so the members come back whole or not at all.
    emptied: (data) =>
      data.project?.members?.length ? inProject(data, () => ({ members: [] })) : data,
    least: (data) =>
      data.project?.members?.length
        ? inProject(data, ({ members }) => ({
            members: null,
            members_total: members!.length,
            members_note: `Over the result budget. ${MEMBER_CALLS}.`,
          }))
        : data,
    takeBack: (data, whole, budget) => {
      const all = restore(data, { members: whole.project!.members }, [
        "members_total",
        "members_note",
      ]);
      return fits(all, budget) ? all : data;
    },
  },
  projectList("issue_custom_fields", (fields, count) => fields.slice(0, count)),
  projectList("issue_categories", (categories, count) => categories.slice(0, count)),
  // The last versions, the newest, as Redmine lists them by id, oldest first.
  projectList("versions", (versions, count) => (count === 0 ? [] : versions.slice(-count))),
  {
    emptied: (data) => (data.custom_fields?.length ? { ...data, custom_fields: [] } : data),
    least: (data) =>
      data.custom_fields?.length ? withFields(data, [], data.custom_fields.length) : data,
    // A field's possible_values can make it far larger than the rest, so a field that does not fit
    // is skipped and the fields after it still have their turn.
    takeBack: (data, whole, budget) => {
      const all = whole.custom_fields!;
      const { custom_fields_omitted: _, ...restored } = { ...data, custom_fields: all };
      if (fits(restored, budget)) return restored;
      let kept: Fields = [];
      for (const field of all) {
        const next = [...kept, field];
        if (fits(withFields(data, next, all.length), budget)) kept = next;
      }
      return kept.length === 0 ? data : withFields(data, kept, all.length);
    },
  },
];

/**
 * `data` whole when it fits the budget. Otherwise every list whose least form makes the result smaller
 * is set to it, and then each takes back what fits, the list whose entries add the fewest bytes first.
 */
function fit(data: Output, budget: ResultBudget): Output {
  if (fits(data, budget)) return data;
  const size = budget.size(data);
  const cut = LISTS.filter((list) => budget.size(list.least(data)) < size)
    .map((list) => ({ list, bytes: size - budget.size(list.emptied(data)) }))
    .sort((a, b) => a.bytes - b.bytes);
  let fitted = cut.reduce((result, { list }) => list.least(result), data);
  for (const { list } of cut) fitted = list.takeBack(fitted, data, budget);
  return fitted;
}
