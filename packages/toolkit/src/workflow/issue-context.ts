import type { Issue } from "@redmine-ts/sdk";
import { z } from "zod";
import { BY_METHOD } from "../catalog-tools.ts";
import { roundHours } from "../hours.ts";
import { fittingCount, jsonBytes } from "../result-budget.ts";
import type { ResultBudget } from "../result-budget.ts";
import { notesLink } from "../text-resources.ts";
import { windowText } from "../text-window.ts";
import type { Client, ResourceLink, ToolSpec } from "../tools.ts";
import { UNTRUSTED } from "../user-text.ts";
import { AttachmentEntry, attachmentEntry } from "./attachment-entry.ts";
import { clip, journalRest, NEVER_CLIP, TEXT_CAP } from "./clip.ts";
import { ChecklistItem, checklistOf } from "./checklists.ts";
import { bestEffort, defineTool, ToolError } from "./define.ts";
import { invalidInput } from "./invalid-input.ts";
import { LINE_CAP } from "./diff.ts";
import { changesOf, FROM_TO_CAP, noteNumber, RELATION_PHRASES, resolveNames } from "./journals.ts";
import type { Lookups } from "./lookups.ts";

export const DEFAULT_JOURNALS = 20;
const MAX_JOURNALS = 100;

const ATTACHMENTS_SHARE = 1 / 4;

const INCLUDES = [
  "children",
  "attachments",
  "relations",
  "journals",
  "watchers",
  "allowed_statuses",
] as const;

const REVERSE = new Map([
  ["relates", "relates"],
  ["duplicates", "duplicated"],
  ["duplicated", "duplicates"],
  ["blocks", "blocked"],
  ["blocked", "blocks"],
  ["precedes", "follows"],
  ["follows", "precedes"],
  ["copied_to", "copied_from"],
  ["copied_from", "copied_to"],
]);

const Ref = z.looseObject({ id: z.int(), name: z.string() });
const day = z.string().nullable().optional();

const Window = z.object({
  offset: z.int(),
  next_offset: z.int().nullable(),
  total_length: z.int(),
});

const IssueSchema = z
  .looseObject({
    id: z.int(),
    project: Ref.optional(),
    tracker: Ref.optional(),
    status: Ref.optional(),
    priority: Ref.optional(),
    author: Ref.optional(),
    assigned_to: Ref.optional(),
    category: Ref.optional(),
    fixed_version: Ref.optional(),
    parent: z.looseObject({ id: z.int().optional() }).optional(),
    subject: z.string(),
    description: z.string().nullable().optional(),
    start_date: day,
    due_date: day,
    done_ratio: z.number().optional(),
    is_private: z.boolean().optional(),
    estimated_hours: z.number().nullable().optional(),
    spent_hours: z.number().optional(),
    custom_fields: z
      .array(
        z.looseObject({
          id: z.int(),
          name: z.string(),
          value: z.union([z.string(), z.null(), z.array(z.string())]).optional(),
        }),
      )
      .optional(),
    created_on: z.string().optional(),
    updated_on: z.string().optional(),
    closed_on: day,
  })
  .describe("The issue as Redmine returns it, description included.");

const Statuses = z
  .array(z.object({ id: z.int(), name: z.string(), is_closed: z.boolean() }))
  .describe("Statuses the workflow lets this API key's user set, the current one included.");

const Relations = z
  .array(
    z.object({
      id: z.int().optional(),
      relation: z.string(),
      issue_id: z.int(),
      delay: z.int().optional(),
    }),
  )
  .describe(
    'Read from this issue: {relation: "blocked by", issue_id: 12} means this issue is blocked by #12.',
  );

const Children = z
  .array(
    z.object({
      id: z.int(),
      subject: z.string().nullable(),
      tracker: z.string().nullable(),
      status: z.string().nullable(),
      is_closed: z.boolean().nullable(),
    }),
  )
  .describe("Direct subtasks.");

const Attachments = z.array(AttachmentEntry);

const LATER_PAGE =
  "Left out on a journals_before or journals_after page, and with journals 0 and full.";

const IssueContextSchema = z.object({
  issue: z.union([
    IssueSchema,
    z
      .object({ id: z.int(), updated_on: z.string().optional() })
      .describe(
        "On a journals_before or journals_after page, and with journals 0 and full: the issue's id and updated_on only.",
      ),
  ]),
  allowed_statuses: Statuses.optional().describe(LATER_PAGE),
  relations: Relations.optional().describe(LATER_PAGE),
  children: Children.optional().describe(LATER_PAGE),
  attachments: Attachments.optional().describe(
    `Newest first. All of them when the whole result fits the budget; otherwise as many as fit in a quarter of it, one at least. ${LATER_PAGE}`,
  ),
  attachments_total: z.int().optional().describe(`The issue's attachments. ${LATER_PAGE}`),
  attachments_omitted: z
    .int()
    .optional()
    .describe(
      `Older attachments left out of attachments. issues_get with this issue_id and include ["attachments"] returns all of them. ${LATER_PAGE}`,
    ),
  watchers: z
    .array(z.object({ id: z.int(), name: z.string() }))
    .optional()
    .describe(`Absent when the key may not see watchers. ${LATER_PAGE}`),
  journals: z
    .array(
      z.object({
        id: z.int(),
        note: z
          .int()
          .describe(
            "N in the issue page's #note-N: the place among the journals this key may see, oldest first, from 1. Lower than Redmine's after a journal hidden from the key's user, such as another user's private note.",
          ),
        user: z.string().nullable(),
        created_on: z.string(),
        notes: z.string(),
        notes_window: Window.optional().describe(
          "A window over the result budget of the notes of a journal in full: pass next_offset as notes_offset, with full [id]; null at the end.",
        ),
        private_notes: z.boolean(),
        changes: z.array(
          z.union([
            z.object({
              field: z.string(),
              from: z.string().nullable(),
              to: z.string().nullable(),
              attachment_id: z
                .int()
                .optional()
                .describe(
                  "On a File change that adds a file the issue still has: the attachment's id, for attachments_download. A file the issue no longer has carries none.",
                ),
            }),
            z.object({
              field: z.string(),
              diff: z
                .string()
                .describe(
                  `In place of from and to for a description on several lines or over ${FROM_TO_CAP} characters, or a custom field on several lines. The changed lines, - old and + new, with one unchanged line around each run. A line over ${LINE_CAP} characters shows the text around each place it changed, with … in place of each part left out. A diff that leaves anything out ends with one clip marker that names the call for all of it. A journal in full is not cut.`,
                ),
            }),
          ]),
        ),
      }),
    )
    .describe(
      "The newest journals after journals_after and before journals_before, and those in full, oldest first, with ids in changes resolved to names.",
    ),
  journals_total: z.int(),
  journals_omitted: z
    .int()
    .describe(
      "Journals after journals_after and older than this page that the next pages return, a journal in full included. With notes_only, the journals with notes only.",
    ),
  journals_before: z
    .int()
    .nullable()
    .describe(
      "Pass as journals_before, with the same journals_after and notes_only, for the next older page. null when no older journal is left out, or when journals is 0.",
    ),
});

const WithChecklist = IssueContextSchema.extend({
  checklist: z
    .array(ChecklistItem)
    .optional()
    .describe(
      `The issue's checklist items, top first, for checklists_update. Kept whole by the result budget. Absent when checklist_unavailable says why. ${LATER_PAGE}`,
    ),
  checklist_unavailable: z
    .string()
    .optional()
    .describe(
      "Why checklist is absent: the key's user lacks View checklist, or the plugin is not installed.",
    ),
});

type IssueContext = z.output<typeof WithChecklist>;

type FirstPage = IssueContext & {
  issue: z.output<typeof IssueSchema>;
  allowed_statuses: z.output<typeof Statuses>;
  relations: z.output<typeof Relations>;
  children: z.output<typeof Children>;
  attachments: z.output<typeof Attachments>;
  attachments_total: number;
  attachments_omitted: number;
};

type Journals = Pick<
  IssueContext,
  "journals" | "journals_total" | "journals_omitted" | "journals_before"
>;

function defineIssueContext(checklists: boolean): ToolSpec {
  return defineTool({
    name: "issue_context",
    title: "Get issue context",
    description: [
      "Everything to work on, triage or summarize an issue in one call, with ids in journals as names. Call it first, not issues_get.",
      `Returns {issue, allowed_statuses: next statuses, relations: read from this issue, children: subtasks with status, ${checklists ? "checklist: items top first, checklist_unavailable, " : ""}attachments: newest first, attachments_total, attachments_omitted, watchers, journals, journals_total, journals_omitted, journals_before}.`,
      "Journals come oldest first. Each one's note is N in #note-N; Redmine's own is higher after one hidden from this key, such as another user's private note.",
      'Over budget, attachments are cut to the newest in a quarter of it (issues_get with include ["attachments"] lists all), then journals stop, then long notes, then a long description, get a clip marker naming the call for all of it.',
      "journals_before, journals_after and the call a journal's clip marker names return the issue as {id, updated_on} only.",
      "Next: issues_transition sets the status by name, issues_update other fields or a note, attachments_download a file.",
    ].join(" "),
    input: z.strictObject({
      issue_id: z.int().positive().describe("The issue id, 123 for #123."),
      journals: z
        .int()
        .min(0)
        .max(MAX_JOURNALS)
        .default(DEFAULT_JOURNALS)
        .describe(
          `How many of the newest journals to include, ${DEFAULT_JOURNALS} by default, at most ${MAX_JOURNALS}, fewer past the result budget. 0 leaves them out.`,
        ),
      journals_before: z
        .int()
        .positive()
        .optional()
        .describe(
          "A journal id, from journals_before of the last result: returns older journals, and the issue as {id, updated_on} only, because the first page carried the rest.",
        ),
      journals_after: z
        .int()
        .positive()
        .optional()
        .describe(
          "A journal id, such as the newest one read: returns only newer journals, and the issue as {id, updated_on} only. Use it to check for replies.",
        ),
      full: z
        .array(z.int().positive())
        .default([])
        .describe(
          "Ids of journals to return unclipped, even if older than the newest `journals`. The page takes in those just before its oldest journal. One that the page does not reach still counts in journals_omitted and comes again on its own page. With journals 0, as a clip marker names, returns the issue as {id, updated_on} only.",
        ),
      notes_offset: z
        .int()
        .min(0)
        .optional()
        .describe(
          "With one id in full: notes_window.next_offset of the last result, for the next window of its notes.",
        ),
      notes_only: z
        .boolean()
        .default(false)
        .describe(
          "true: only journals with notes, each with its changes, for reading the discussion. journals, journals_omitted and journals_before count and page those only; journals_total and note still count every journal. A journal in full comes either way.",
        ),
    }),
    output: checklists ? WithChecklist : IssueContextSchema,
    ...BY_METHOD.GET,
    budgeted: true,
    alwaysLoad: true,
    run: async (rm, input, { lookups, budget }) => {
      if (input.notes_offset !== undefined && input.full.length !== 1) {
        throw invalidInput(
          `notes_offset needs exactly one journal id in full, and full has ${input.full.length}`,
        );
      }
      const context = await issueContext(rm, lookups, input, budget, checklists);
      const { structured, links } = windowNotes(context, input, budget);
      return { structured, extra: links };
    },
  });
}

export const issueContextTool: ToolSpec = defineIssueContext(false);

export const issueContextWithChecklistTool: ToolSpec = defineIssueContext(true);

/**
 * Windows the notes of journals in `full`, newest first, while the result passes the budget. With one id in `full`,
 * its notes are the text being paged, from `notes_offset`.
 */
function windowNotes(
  context: IssueContext,
  { issue_id, full, notes_offset = 0 }: ContextInput,
  budget: ResultBudget,
) {
  const links: Array<ResourceLink> = [];
  const paged = full.length === 1;
  let structured = context;
  for (const [at, journal] of [...context.journals.entries()].toReversed()) {
    if (!full.includes(journal.id)) {
      continue;
    }
    const start = structured;
    structured = windowText(
      journal.notes,
      notes_offset,
      budget,
      "notes_offset",
      paged,
      (notes, notes_window) =>
        notes_window === undefined
          ? start
          : { ...start, journals: start.journals.with(at, { ...journal, notes, notes_window }) },
    );
    if (structured !== start) {
      links.push(notesLink(issue_id, journal.id));
    }
  }
  return { structured, links };
}

interface ContextInput {
  readonly issue_id: number;
  readonly journals: number;
  readonly full: ReadonlyArray<number>;
  readonly journals_before?: number | undefined;
  readonly journals_after?: number | undefined;
  readonly notes_only?: boolean | undefined;
  readonly notes_offset?: number | undefined;
}

async function issueContext(
  rm: Client,
  lookups: Lookups,
  input: ContextInput,
  budget: ResultBudget | undefined,
  checklists: boolean,
): Promise<IssueContext> {
  const issue = await rm.issues.get({ issue_id: input.issue_id, include: [...INCLUDES] });
  const unknown = input.full.filter(
    (id) => !(issue.journals ?? []).some((journal) => journal.id === id),
  );
  if (unknown.length > 0) {
    throw new ToolError(
      `Issue ${issue.id} has no journal ${unknown.join(" or ")} that this API key can read. Journal ids come from journals[].id or a clip marker.`,
      { kind: "unknown_journal", issue_id: issue.id, journal_ids: unknown },
    );
  }
  const fullOnly = input.journals === 0 && input.full.length > 0;
  if (input.journals_before === undefined && input.journals_after === undefined && !fullOnly) {
    return firstPage(rm, lookups, issue, input, budget, checklists);
  }
  const page = await journalPage(rm, lookups, issue, input, budget);
  const head = { issue: { id: issue.id, updated_on: issue.updated_on } };
  return fitJournalPage({ complete: head, described: head, clipped: head }, page, input, budget);
}

async function firstPage(
  rm: Client,
  lookups: Lookups,
  issue: Issue,
  input: ContextInput,
  budget: ResultBudget | undefined,
  checklists: boolean,
): Promise<FirstPage> {
  const [page, children, checklist] = await Promise.all([
    journalPage(rm, lookups, issue, input, budget),
    childrenOf(rm, issue),
    checklists ? checklistOf(rm, issue.id) : {},
  ]);
  const fields = Object.fromEntries(
    Object.entries(issue).filter(([key]) => !(INCLUDES as ReadonlyArray<string>).includes(key)),
  );
  const { description } = issue;
  const files = (issue.attachments ?? []).toSorted(newestFirst).map(attachmentEntry);
  const listed =
    budget === undefined
      ? files.length
      : fittingCount(
          { bytes: Math.floor(budget.bytes * ATTACHMENTS_SHARE), size: jsonBytes },
          files.length,
          (count) => ({ attachments: files.slice(0, count) }),
        );
  const head = {
    issue: { ...roundHours(fields), id: issue.id, subject: issue.subject, description },
    allowed_statuses: (issue.allowed_statuses ?? []).map(({ id, name, is_closed }) => ({
      id,
      name,
      is_closed,
    })),
    relations: (issue.relations ?? []).flatMap((relation) => relationFrom(issue.id, relation)),
    children,
    ...checklist,
    attachments: files.slice(0, listed),
    attachments_total: files.length,
    attachments_omitted: files.length - listed,
    ...(issue.watchers === undefined
      ? {}
      : { watchers: issue.watchers.map(({ id, name }) => ({ id, name })) }),
  };
  const cut =
    description === null
      ? null
      : clip(
          description,
          TEXT_CAP,
          `Call issues_get with issue_id ${issue.id} for all of it.`,
          budget,
        );
  const clipped =
    cut === description ? head : { ...head, issue: { ...head.issue, description: cut } };
  const complete = { ...head, attachments: files, attachments_omitted: 0 };
  return fitJournalPage({ complete, described: head, clipped }, page, input, budget);
}

interface JournalPage {
  readonly available: number;
  clippable(count: number): Array<number>;
  page(count: number, wholeNotes: ReadonlySet<number>): Journals;
}

async function journalPage(
  rm: Client,
  lookups: Lookups,
  issue: Issue,
  { journals, full, journals_before, journals_after, notes_only }: ContextInput,
  budget: ResultBudget | undefined,
): Promise<JournalPage> {
  const all = issue.journals ?? [];
  const whole = new Set(full);
  const range = before(after(all, journals_after), journals_before).filter(
    (journal) => !notes_only || (journal.notes ?? "").trim() !== "",
  );
  const newest = journals === 0 ? [] : range.slice(-journals);
  const candidates = all.filter((journal) => newest.includes(journal) || whole.has(journal.id));
  const names = await resolveNames(rm, lookups, issue, candidates);
  const customFields = new Map((issue.custom_fields ?? []).map((cf) => [String(cf.id), cf.name]));
  const files = new Set((issue.attachments ?? []).map((file) => String(file.id)));
  const entries = new Map(
    candidates.map((journal) => {
      const rest = whole.has(journal.id) ? NEVER_CLIP : journalRest(issue.id, journal.id);
      const entry: IssueContext["journals"][number] = {
        id: journal.id,
        note: noteNumber(all, journal),
        user: journal.user?.name ?? null,
        created_on: journal.created_on,
        notes: journal.notes ?? "",
        private_notes: journal.private_notes ?? false,
        changes: changesOf(journal, names, customFields, files, rest),
      };
      return [journal, { entry, notes: clip(entry.notes, TEXT_CAP, rest, budget) }];
    }),
  );
  const pageOf = (count: number) => {
    if (count === 0) {
      return [];
    }
    const older = range.slice(0, range.length - count);
    return range.slice(older.findLastIndex((journal) => !whole.has(journal.id)) + 1);
  };
  return {
    available: newest.length,
    clippable: (count) => {
      const page = pageOf(count);
      return [...entries]
        .flatMap(([journal, { entry, notes }]) =>
          page.includes(journal) && notes !== entry.notes ? [journal.id] : [],
        )
        .toReversed();
    },
    page: (count, wholeNotes) => {
      const page = pageOf(count);
      const [first] = page;
      const omitted = range.length - page.length;
      return {
        journals: [...entries].flatMap(([journal, { entry, notes }]) => {
          if (!page.includes(journal) && !whole.has(journal.id)) {
            return [];
          }
          return [wholeNotes.has(journal.id) ? entry : { ...entry, notes }];
        }),
        journals_total: all.length,
        journals_omitted: omitted,
        journals_before: first !== undefined && omitted > 0 ? first.id : null,
      };
    },
  };
}

interface Heads<H> {
  readonly complete: H;
  readonly described: H;
  readonly clipped: H;
}

function fitJournalPage<H extends Omit<IssueContext, keyof Journals>>(
  { complete, described, clipped }: Heads<H>,
  journals: JournalPage,
  input: ContextInput,
  budget: ResultBudget | undefined,
): H & Journals {
  const build = (start: H, count: number, wholeNotes: ReadonlySet<number>) => ({
    ...start,
    ...journals.page(count, wholeNotes),
  });
  if (budget === undefined) {
    return build(clipped, journals.available, new Set());
  }
  const fits = (result: unknown) => budget.size(result) <= budget.bytes;
  const all = build(complete, journals.available, new Set(journals.clippable(journals.available)));
  if (fits(all)) {
    return all;
  }
  const page = (start: H) => {
    const count = fittingCount(budget, journals.available, (candidate) =>
      build(start, candidate, new Set()),
    );
    const wholeNotes = new Set<number>();
    for (const id of journals.clippable(count)) {
      wholeNotes.add(id);
      if (!fits(build(start, count, wholeNotes))) {
        wholeNotes.delete(id);
      }
    }
    return build(start, count, wholeNotes);
  };
  const withDescription = page(described);
  if (described === clipped || fits(withDescription)) {
    return withDescription;
  }
  const cut = page(clipped);
  if (fits(cut)) {
    return cut;
  }
  const windowed = (result: H & Journals) => fits(windowNotes(result, input, budget).structured);
  return windowed(withDescription) || !windowed(cut) ? withDescription : cut;
}

function before(all: ReadonlyArray<Journal>, id: number | undefined): ReadonlyArray<Journal> {
  if (id === undefined) {
    return all;
  }
  const at = all.findIndex((journal) => journal.id === id);
  return at === -1 ? all.filter((journal) => journal.id < id) : all.slice(0, at);
}

function after(all: ReadonlyArray<Journal>, id: number | undefined): ReadonlyArray<Journal> {
  if (id === undefined) {
    return all;
  }
  const at = all.findIndex((journal) => journal.id === id);
  return at === -1 ? all.filter((journal) => journal.id > id) : all.slice(at + 1);
}

type Journal = NonNullable<Issue["journals"]>[number];

type Attachment = NonNullable<Issue["attachments"]>[number];

function newestFirst(a: Attachment, b: Attachment): number {
  return Date.parse(b.created_on) - Date.parse(a.created_on) || b.id - a.id;
}

function relationFrom(
  issueId: number,
  { id, issue_id: from, issue_to_id: to, relation_type: type, delay }: Relation,
): z.output<typeof Relations> {
  if (from === undefined || to === undefined || type === undefined) {
    return [];
  }
  const outgoing = from === issueId;
  const own = outgoing ? type : (REVERSE.get(type) ?? type);
  return [
    {
      ...(id === undefined ? {} : { id }),
      relation: RELATION_PHRASES.get(own) ?? own,
      issue_id: outgoing ? to : from,
      ...(delay === null || delay === undefined ? {} : { delay }),
    },
  ];
}

type Relation = NonNullable<Issue["relations"]>[number];

/** include=children carries no status, so one list of the direct subtasks adds it. */
async function childrenOf(rm: Client, issue: Issue): Promise<z.output<typeof Children>> {
  const direct = issue.children ?? [];
  if (direct.length === 0) {
    return [];
  }
  const statuses = await bestEffort(async () => {
    const listing = rm.issues.list({ where: { parent_id: issue.id, status_id: "any" } });
    const { items } = await listing.page({ limit: 100 });
    return new Map(items.map((child) => [child.id, child.status]));
  }, new Map<number, Issue["status"]>());
  return direct.flatMap(({ id, subject, tracker }) => {
    if (id === undefined) {
      return [];
    }
    const status = statuses.get(id);
    return [
      {
        id,
        subject: subject ?? null,
        tracker: tracker?.name ?? null,
        status: status?.name ?? null,
        is_closed: status?.is_closed ?? null,
      },
    ];
  });
}

export async function issueMarkdown(
  rm: Client,
  lookups: Lookups,
  issue_id: number,
  checklists: boolean,
): Promise<string> {
  const issue = await rm.issues.get({ issue_id, include: [...INCLUDES] });
  const input = { issue_id, journals: DEFAULT_JOURNALS, full: [] };
  const files = (issue.attachments ?? []).toSorted(newestFirst);
  return markdown(await firstPage(rm, lookups, issue, input, undefined, checklists), files);
}

function markdown(context: FirstPage, files: ReadonlyArray<Attachment>): string {
  const { issue, journals } = context;
  const facts: Array<[string, string | number | null | undefined]> = [
    ["Project", issue.project?.name],
    ["Status", issue.status?.name],
    ["Priority", issue.priority?.name],
    ["Assignee", issue.assigned_to?.name],
    ["Author", issue.author?.name],
    ["Category", issue.category?.name],
    ["Target version", issue.fixed_version?.name],
    ["Parent task", issue.parent?.id === undefined ? undefined : `#${issue.parent.id}`],
    ["Start date", issue.start_date],
    ["Due date", issue.due_date],
    ["Done", issue.done_ratio === undefined ? undefined : `${issue.done_ratio}%`],
    ["Estimated hours", issue.estimated_hours],
    ["Spent hours", issue.spent_hours],
    ["Private", issue.is_private ? "yes" : undefined],
    ["Created", issue.created_on],
    ["Updated", issue.updated_on],
    ["Closed", issue.closed_on],
    ...(issue.custom_fields ?? []).map(({ name, value }): [string, string | null | undefined] => [
      name,
      Array.isArray(value) ? value.join(", ") : value,
    ]),
    [
      "Allowed statuses",
      context.allowed_statuses.map(({ id, name }) => `${name} (${id})`).join(", "),
    ],
  ];
  const lines = [
    `> ${UNTRUSTED}`,
    "",
    `# ${issue.tracker?.name ?? "Issue"} #${issue.id}: ${issue.subject}`,
    "",
    ...facts.flatMap(([label, value]) =>
      value === undefined || value === null || value === "" ? [] : [`- ${label}: ${String(value)}`],
    ),
    ...section("Description", [quote(issue.description ?? "") || "(none)"]),
    ...section(
      "Relations",
      context.relations.map(
        ({ relation, issue_id, delay }) =>
          `- ${relation} #${issue_id}${delay === undefined ? "" : ` (delay ${delay} days)`}`,
      ),
    ),
    ...section(
      "Subtasks",
      context.children.map(({ id, subject, tracker, status }) => {
        const about = [tracker, status].filter((part) => part !== null).join(", ");
        return `- #${id} ${subject ?? ""}${about === "" ? "" : ` (${about})`}`;
      }),
    ),
    ...section(
      "Checklist",
      context.checklist_unavailable === undefined
        ? (context.checklist ?? []).map(({ subject, is_done, is_section }) =>
            is_section ? `- **${subject}**` : `- [${is_done ? "x" : " "}] ${subject}`,
          )
        : [context.checklist_unavailable],
    ),
    ...section(
      "Attachments",
      files.map(
        (file) =>
          `- ${file.filename} (id ${file.id}, ${file.filesize} bytes, ${file.content_type ?? "unknown type"}${file.author ? `, by ${file.author.name}` : ""}, ${file.created_on})${file.description ? `: ${file.description}` : ""}`,
      ),
    ),
    ...section(
      "Watchers",
      context.watchers?.length ? [context.watchers.map(({ name }) => name).join(", ")] : [],
    ),
  ];
  if (context.journals_total > 0) {
    lines.push("", "## Journals", "");
    if (context.journals_omitted > 0) {
      lines.push(
        `The newest ${journals.length} of ${context.journals_total}, oldest first; ${context.journals_omitted} older left out. The issue_context tool returns them with journals_before: ${context.journals_before}.`,
      );
    }
    for (const journal of journals) {
      lines.push(
        "",
        `### #note-${journal.note}, ${journal.created_on}, ${journal.user ?? "unknown user"} (journal ${journal.id}${journal.private_notes ? ", private notes" : ""})`,
        "",
        ...journal.changes.flatMap((change) =>
          "diff" in change
            ? [`- ${change.field}:`, ...diffBlock(change.diff).map((line) => `  ${line}`)]
            : [`- ${change.field}: ${change.from || "none"} → ${change.to || "none"}`],
        ),
      );
      if (journal.notes !== "") {
        lines.push(...(journal.changes.length > 0 ? [""] : []), quote(journal.notes));
      }
    }
  }
  return `${lines.join("\n")}\n`;
}

function section(title: string, body: ReadonlyArray<string>): Array<string> {
  return body.length === 0 ? [] : ["", `## ${title}`, "", ...body];
}

function diffBlock(diff: string): Array<string> {
  const fence = "`".repeat(Math.max(2, ...(diff.match(/`+/g) ?? []).map((run) => run.length)) + 1);
  return [`${fence}diff`, ...diff.split("\n"), fence];
}

function quote(text: string): string {
  if (text === "") {
    return "";
  }
  return text
    .split(/\r?\n/)
    .map((line) => `> ${line}`.trimEnd())
    .join("\n");
}
