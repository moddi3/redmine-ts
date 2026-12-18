import type { Issue } from "@redmine-ts/sdk";
import { z } from "zod";
import { isJsonObject } from "../json.ts";
import type { JsonObject } from "../json.ts";
import type { Client } from "../tools.ts";
import { bestEffort } from "./define.ts";
import { lineDiff } from "./diff.ts";
import { projectMembers } from "./lookups.ts";
import type { Lookups } from "./lookups.ts";

export const FROM_TO_CAP = 350;

export type Journal = NonNullable<Issue["journals"]>[number];
type Detail = Journal["details"][number];

export type Change =
  | { field: string; from: string | null; to: string | null; attachment_id?: number }
  | { field: string; diff: string; journal_uri?: string };

export type Kind = "status" | "tracker" | "priority" | "user" | "category" | "version" | "project";

export type Names = ReadonlyMap<Kind, ReadonlyMap<string, string>>;

const ATTRIBUTES = new Map<string, { label: string; kind?: Kind }>([
  ["project_id", { label: "Project", kind: "project" }],
  ["tracker_id", { label: "Tracker", kind: "tracker" }],
  ["status_id", { label: "Status", kind: "status" }],
  ["priority_id", { label: "Priority", kind: "priority" }],
  ["assigned_to_id", { label: "Assignee", kind: "user" }],
  ["author_id", { label: "Author", kind: "user" }],
  ["category_id", { label: "Category", kind: "category" }],
  ["fixed_version_id", { label: "Target version", kind: "version" }],
  ["parent_id", { label: "Parent task" }],
  ["child_id", { label: "Subtask" }],
  ["subject", { label: "Subject" }],
  ["description", { label: "Description" }],
  ["start_date", { label: "Start date" }],
  ["due_date", { label: "Due date" }],
  ["done_ratio", { label: "% Done" }],
  ["estimated_hours", { label: "Estimated time" }],
  ["is_private", { label: "Private" }],
]);

export const RELATION_PHRASES: ReadonlyMap<string, string> = new Map([
  ["relates", "related to"],
  ["duplicates", "duplicates"],
  ["duplicated", "duplicated by"],
  ["blocks", "blocks"],
  ["blocked", "blocked by"],
  ["precedes", "precedes"],
  ["follows", "follows"],
  ["copied_to", "copied to"],
  ["copied_from", "copied from"],
]);

function referencedIds(journals: ReadonlyArray<Journal>): Map<Kind, Set<string>> {
  const ids = new Map<Kind, Set<string>>();
  for (const { details } of journals) {
    for (const { property, name, old_value, new_value } of details) {
      const kind = property === "attr" ? ATTRIBUTES.get(name)?.kind : undefined;
      if (kind === undefined) {
        continue;
      }
      const set = ids.get(kind) ?? new Set();
      for (const value of [old_value, new_value]) {
        if (value) {
          set.add(value);
        }
      }
      ids.set(kind, set);
    }
  }
  return ids;
}

export function noteNumber(journals: ReadonlyArray<Journal>, journal: Journal): number {
  return journals.indexOf(journal) + 1;
}

export interface JournalEntry {
  readonly id: number;
  readonly note: number;
  readonly user: string | null;
  readonly created_on: string;
  readonly notes: string;
  readonly private_notes: boolean;
  readonly changes: Array<Change>;
}

export interface Labels {
  readonly names: Names;
  readonly customFields: ReadonlyMap<string, string>;
  readonly files: ReadonlySet<string>;
}

export function labelsOf(issue: Issue, names: Names): Labels {
  return {
    names,
    customFields: new Map((issue.custom_fields ?? []).map((cf) => [String(cf.id), cf.name])),
    files: new Set((issue.attachments ?? []).map((file) => String(file.id))),
  };
}

/** With `journalUri`, a long diff is cut and names it; without, every diff comes whole. */
export function journalEntry(
  issue: Issue,
  journal: Journal,
  labels: Labels,
  journalUri: string | undefined,
): JournalEntry {
  return {
    id: journal.id,
    note: noteNumber(issue.journals ?? [], journal),
    user: journal.user?.name ?? null,
    created_on: journal.created_on,
    notes: journal.notes ?? "",
    private_notes: journal.private_notes ?? false,
    changes: journal.details.map((detail) => change(detail, labels, journalUri)),
  };
}

function change(
  detail: Detail,
  { names, customFields, files }: Labels,
  journalUri: string | undefined,
): Change {
  const field = fieldLabel(detail, customFields);
  const diff = diffOf(detail, journalUri);
  if (diff !== undefined) {
    return { field, ...diff };
  }
  const { old_value: from, new_value: to } = detail;
  const render = renderer(detail, names);
  const show = (value: string | null): string | null =>
    value === null || value === "" ? value : render(value);
  const changed = { field, from: show(from), to: show(to) };
  return detail.property === "attachment" && to !== null && files.has(detail.name)
    ? { ...changed, attachment_id: Number(detail.name) }
    : changed;
}

const RawDetail = z.object({
  property: z.string(),
  name: z.string(),
  old_value: z.string().nullable(),
  new_value: z.string().nullable(),
});

export function withDiffs(
  issue: JsonObject,
  journalUri: (issueId: number, journalId: number) => string,
): JsonObject {
  const { journals } = issue;
  if (!Array.isArray(journals)) {
    return issue;
  }
  return {
    ...issue,
    journals: journals.map((journal: unknown) => {
      if (!isJsonObject(journal) || !Array.isArray(journal.details)) {
        return journal;
      }
      const uri = journalUri(Number(issue.id), Number(journal.id));
      return {
        ...journal,
        details: journal.details.map((detail: unknown) => {
          const parsed = RawDetail.safeParse(detail);
          if (!parsed.success) {
            return detail;
          }
          const diff = diffOf(parsed.data, uri);
          const { property, name } = parsed.data;
          return diff === undefined ? detail : { property, name, ...diff };
        }),
      };
    }),
  };
}

function diffOf(
  detail: Detail,
  journalUri: string | undefined,
): { diff: string; journal_uri?: string } | undefined {
  if (!showsAsDiff(detail)) {
    return undefined;
  }
  const { old_value, new_value } = detail;
  const { diff, cut } = lineDiff(old_value ?? "", new_value ?? "", journalUri !== undefined);
  return cut && journalUri !== undefined ? { diff, journal_uri: journalUri } : { diff };
}

function showsAsDiff({ property, name, old_value, new_value }: Detail): boolean {
  const values = [old_value ?? "", new_value ?? ""];
  if (property === "cf") {
    return values.some(spansLines);
  }
  if (property === "attr" && name === "description") {
    return values.some((value) => spansLines(value) || value.length > FROM_TO_CAP);
  }
  return false;
}

function spansLines(value: string): boolean {
  return /[\r\n]/.test(value);
}

function fieldLabel({ property, name }: Detail, customFields: ReadonlyMap<string, string>): string {
  switch (property) {
    case "attr":
      return ATTRIBUTES.get(name)?.label ?? name;
    case "cf":
      return customFields.get(name) ?? `Custom field ${name}`;
    case "attachment":
      return "File";
    case "relation":
      return "Relation";
    default:
      return `${property} ${name}`;
  }
}

function renderer({ property, name }: Detail, names: Names): (value: string) => string {
  // The value is the other issue, and `name` is the type as it reads from this one.
  if (property === "relation") {
    return (id) => `${RELATION_PHRASES.get(name) ?? name} #${id}`;
  }
  if (property !== "attr") {
    return (value) => value;
  }
  if (name === "parent_id" || name === "child_id") {
    return (id) => `#${id}`;
  }
  const kind = ATTRIBUTES.get(name)?.kind;
  const known = kind === undefined ? undefined : names.get(kind);
  return (value) => known?.get(value) ?? value;
}

type Named = { id?: number; name?: string } | undefined;

export async function resolveNames(
  rm: Client,
  lookups: Lookups,
  issue: Issue,
  journals: ReadonlyArray<Journal>,
): Promise<Names> {
  const seeds: Record<Kind, ReadonlyArray<Named>> = {
    status: [issue.status, ...(issue.allowed_statuses ?? [])],
    tracker: [issue.tracker],
    priority: [issue.priority],
    user: [
      issue.author,
      issue.assigned_to,
      ...(issue.watchers ?? []),
      ...(issue.journals ?? []).map((journal) => journal.user),
    ],
    category: [issue.category],
    version: [issue.fixed_version],
    project: [issue.project],
  };
  const names = new Map<Kind, Map<string, string>>();
  await Promise.all(
    [...referencedIds(journals)].map(async ([kind, ids]) => {
      const known = new Map<string, string>();
      const add = (refs: ReadonlyArray<Named>): void => {
        for (const ref of refs) {
          if (ref?.id !== undefined && ref.name !== undefined) {
            known.set(String(ref.id), ref.name);
          }
        }
      };
      add(seeds[kind]);
      const missing = [...ids].filter((id) => !known.has(id));
      if (missing.length > 0) {
        add(await bestEffort(() => lookup(rm, lookups, issue, kind, missing), []));
      }
      names.set(kind, known);
    }),
  );
  return names;
}

async function lookup(
  rm: Client,
  lookups: Lookups,
  issue: Issue,
  kind: Kind,
  missing: ReadonlyArray<string>,
): Promise<ReadonlyArray<Named>> {
  const project_id = issue.project?.id;
  switch (kind) {
    case "status":
      return lookups.statuses();
    case "tracker":
      return lookups.trackers();
    case "priority":
      return lookups.priorities();
    case "project":
      return Promise.all(
        missing.map((id) =>
          bestEffort(() => rm.projects.get({ project_id: Number(id) }), undefined),
        ),
      );
    default:
      break;
  }
  if (project_id === undefined) {
    return [];
  }
  switch (kind) {
    case "user": {
      const { members } = await projectMembers(rm, project_id);
      return members.map((member) => member.user ?? member.group);
    }
    case "category":
      return rm.issueCategories.list({ project_id }).all();
    case "version":
      return rm.versions.list({ project_id }).all();
  }
}
