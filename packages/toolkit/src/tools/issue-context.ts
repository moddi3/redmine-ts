import type { Issue } from "@redmine-ts/sdk";
import { z } from "zod";
import { BY_METHOD } from "../catalog-tools.ts";
import { roundHours } from "../hours.ts";
import { fittingCount, jsonBytes } from "../result-budget.ts";
import type { ResultBudget } from "../result-budget.ts";
import { TEXT_HASH, TextRange, wholeText } from "../text-range.ts";
import { descriptionUri, journalUri, notesUri, textLink } from "../text-resources.ts";
import type { Client, ToolSpec } from "../tools.ts";
import { UNTRUSTED } from "../user-text.ts";
import { AttachmentEntry, attachmentEntry } from "./attachment-entry.ts";
import { ChecklistItem, checklistOf } from "./checklists.ts";
import { defineTool } from "./define.ts";
import type { Assert, Equals } from "./define.ts";
import { bestEffort } from "../workflows/errors.ts";
import { CHANGE_CAP, LINE_CAP } from "../workflows/diff.ts";
import { journalBody, journalHeading, quote } from "./journal-markdown.ts";
import {
  FROM_TO_CAP,
  journalEntry,
  labelsOf,
  RELATION_PHRASES,
  resolveNames,
} from "../workflows/journals.ts";
import type { JournalEntry } from "../workflows/journals.ts";
import type { Lookups } from "../workflows/lookups.ts";
import { overview, overviewLine } from "./overview.ts";
import type { Overview } from "./overview.ts";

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
    description_range: TextRange.optional().describe(
      "Present when a long description was cut to its start: text_read with uri, next_offset as offset, and hash returns the rest.",
    ),
    description_hash: z.string().optional().describe(TEXT_HASH),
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

const LATER_PAGE = "Left out on a journals_before or journals_after page.";

const IssueContextSchema = z.object({
  issue: z.union([
    IssueSchema,
    z
      .object({ id: z.int(), updated_on: z.string().optional() })
      .describe("On a journals_before or journals_after page: the issue's id and updated_on only."),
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
        notes_range: TextRange.optional().describe(
          "Present when long notes were cut to their start: text_read with uri, next_offset as offset, and hash returns the rest.",
        ),
        notes_hash: z.string().optional().describe(TEXT_HASH),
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
                  `In place of from and to for a description on several lines or over ${FROM_TO_CAP} characters, or a custom field on several lines. The changed lines, - old and + new, with one unchanged line around each run, cut to about ${CHANGE_CAP} characters. A line over ${LINE_CAP} characters shows the text around each place it changed, with … in place of each part left out.`,
                ),
              journal_uri: z
                .string()
                .optional()
                .describe(
                  "Present when diff leaves anything out: the journal as Markdown with every change in full, for text_read or a resource read.",
                ),
            }),
          ]),
        ),
      }),
    )
    .describe(
      "The newest journals after journals_after and before journals_before, oldest first, with ids in changes resolved to names.",
    ),
  journals_total: z.int(),
  journals_omitted: z
    .int()
    .describe(
      "Journals after journals_after and older than this page that the next pages return. With notes_only, the journals with notes only.",
    ),
  journals_before: z
    .int()
    .nullable()
    .describe(
      "Pass as journals_before, with the same journals_after and notes_only, for the next older page. null when no older journal is left out, or when journals is 0.",
    ),
});

/** Fails to compile when a journal's schema and `JournalEntry`, which it extends with its text range, drift apart. */
declare const _mirrors: [
  Assert<
    Equals<
      Omit<z.output<typeof IssueContextSchema>["journals"][number], "notes_range" | "notes_hash">,
      JournalEntry
    >
  >,
];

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
      'Over budget, attachments are cut to the newest in a quarter of it (issues_get with include ["attachments"] lists all), then journals stop, then long notes, then a long description, come as their start and a <field>_range for text_read.',
      "One whole journal: text_read redmine://issues/{issue_id}/journals/{journal_id}.",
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
      notes_only: z
        .boolean()
        .default(false)
        .describe(
          "true: only journals with notes, each with its changes, for reading the discussion. journals, journals_omitted and journals_before count and page those only; journals_total and note still count every journal.",
        ),
    }),
    output: checklists ? WithChecklist : IssueContextSchema,
    ...BY_METHOD.GET,
    budgeted: true,
    returnsRanges: true,
    alwaysLoad: true,
    run: async (rm, input, { lookups, budget }) => {
      const structured = await issueContext(rm, lookups, input, budget, checklists);
      const ranges = [
        "description_range" in structured.issue ? structured.issue.description_range : undefined,
        ...structured.journals.map((journal) => journal.notes_range),
      ];
      return { structured, extra: ranges.flatMap((range) => (range ? [textLink(range.uri)] : [])) };
    },
  });
}

export const issueContextTool: ToolSpec = defineIssueContext(false);

export const issueContextWithChecklistTool: ToolSpec = defineIssueContext(true);

interface ContextInput {
  readonly issue_id: number;
  readonly journals: number;
  readonly journals_before?: number | undefined;
  readonly journals_after?: number | undefined;
  readonly notes_only?: boolean | undefined;
}

async function issueContext(
  rm: Client,
  lookups: Lookups,
  input: ContextInput,
  budget: ResultBudget,
  checklists: boolean,
): Promise<IssueContext> {
  const issue = await rm.issues.get({ issue_id: input.issue_id, include: [...INCLUDES] });
  if (input.journals_before === undefined && input.journals_after === undefined) {
    return firstPage(rm, lookups, issue, input, budget, true, checklists);
  }
  const page = await journalPage(rm, lookups, issue, input, budget);
  const head = { issue: { id: issue.id, updated_on: issue.updated_on } };
  return fitJournalPage({ complete: head, described: head, short: head }, page, budget);
}

async function firstPage(
  rm: Client,
  lookups: Lookups,
  issue: Issue,
  input: ContextInput,
  budget: ResultBudget,
  fit: boolean,
  checklists: boolean,
): Promise<FirstPage> {
  const [page, children, checklist, cut, whole] = await Promise.all([
    journalPage(rm, lookups, issue, input, budget),
    childrenOf(rm, issue),
    checklists ? checklistOf(rm, issue.id) : {},
    issue.description
      ? overview(issue.description, descriptionUri(issue.id), "description", budget)
      : undefined,
    issue.description ? wholeText(issue.description, descriptionUri(issue.id)) : undefined,
  ]);
  const fields = Object.fromEntries(
    Object.entries(issue).filter(([key]) => !(INCLUDES as ReadonlyArray<string>).includes(key)),
  );
  const { description } = issue;
  const files = (issue.attachments ?? []).toSorted(newestFirst).map(attachmentEntry);
  const listed = fit
    ? fittingCount(
        { bytes: Math.floor(budget.bytes * ATTACHMENTS_SHARE), size: jsonBytes },
        files.length,
        (count) => ({ attachments: files.slice(0, count) }),
      )
    : files.length;
  const head = {
    issue: {
      ...roundHours(fields),
      id: issue.id,
      subject: issue.subject,
      description,
      ...(whole === undefined ? {} : { description_hash: whole.hash }),
    },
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
  const short =
    cut === undefined
      ? head
      : {
          ...head,
          issue: {
            ...withoutKey(head.issue, "description_hash"),
            description: cut.text,
            description_range: cut.range,
          },
        };
  const complete = { ...head, attachments: files, attachments_omitted: 0 };
  return fitJournalPage({ complete, described: head, short }, page, fit ? budget : undefined);
}

interface JournalPage {
  readonly available: number;
  /** Ids of the journals on a page of `count` whose notes come as an overview, newest first. */
  shortened(count: number): Array<number>;
  page(count: number, wholeNotes: ReadonlySet<number>): Journals;
}

async function journalPage(
  rm: Client,
  lookups: Lookups,
  issue: Issue,
  { journals, journals_before, journals_after, notes_only }: ContextInput,
  budget: ResultBudget,
): Promise<JournalPage> {
  const all = issue.journals ?? [];
  const range = before(after(all, journals_after), journals_before).filter(
    (journal) => !notes_only || (journal.notes ?? "").trim() !== "",
  );
  const newest = journals === 0 ? [] : range.slice(-journals);
  const labels = labelsOf(issue, await resolveNames(rm, lookups, issue, newest));
  const entries = await Promise.all(
    newest.map(async (journal) => {
      const entry = journalEntry(issue, journal, labels, journalUri(issue.id, journal.id));
      const uri = notesUri(issue.id, journal.id);
      const [cut, whole] = await Promise.all([
        overview(entry.notes, uri, "notes", budget),
        entry.notes === "" ? undefined : wholeText(entry.notes, uri),
      ]);
      return { entry: whole === undefined ? entry : { ...entry, notes_hash: whole.hash }, cut };
    }),
  );
  const pageOf = (count: number) => entries.slice(entries.length - count);
  return {
    available: newest.length,
    shortened: (count) =>
      pageOf(count)
        .flatMap(({ entry, cut }) => (cut === undefined ? [] : [entry.id]))
        .toReversed(),
    page: (count, wholeNotes) => {
      const page = pageOf(count);
      const omitted = range.length - page.length;
      const first = page[0]?.entry.id;
      return {
        journals: page.map((journal) =>
          wholeNotes.has(journal.entry.id) ? journal.entry : shown(journal),
        ),
        journals_total: all.length,
        journals_omitted: omitted,
        journals_before: first !== undefined && omitted > 0 ? first : null,
      };
    },
  };
}

function shown({
  entry,
  cut,
}: {
  entry: JournalEntry & { readonly notes_hash?: string };
  cut: Overview | undefined;
}) {
  return cut === undefined
    ? entry
    : { ...withoutKey(entry, "notes_hash"), notes: cut.text, notes_range: cut.range };
}

function withoutKey<T extends object, K extends keyof T>(record: T, key: K): Omit<T, K> {
  const { [key]: _, ...rest } = record;
  return rest;
}

interface Heads<H> {
  readonly complete: H;
  readonly described: H;
  readonly short: H;
}

function fitJournalPage<H extends Omit<IssueContext, keyof Journals>>(
  { complete, described, short }: Heads<H>,
  journals: JournalPage,
  budget: ResultBudget | undefined,
): H & Journals {
  const build = (start: H, count: number, wholeNotes: ReadonlySet<number>) => ({
    ...start,
    ...journals.page(count, wholeNotes),
  });
  if (budget === undefined) {
    return build(short, journals.available, new Set());
  }
  const fits = (result: unknown) => budget.size(result) <= budget.bytes;
  const all = build(complete, journals.available, new Set(journals.shortened(journals.available)));
  if (fits(all)) {
    return all;
  }
  const page = (start: H) => {
    const count = fittingCount(budget, journals.available, (candidate) =>
      build(start, candidate, new Set()),
    );
    const wholeNotes = new Set<number>();
    for (const id of journals.shortened(count)) {
      wholeNotes.add(id);
      if (!fits(build(start, count, wholeNotes))) {
        wholeNotes.delete(id);
      }
    }
    return build(start, count, wholeNotes);
  };
  const withDescription = page(described);
  if (described === short || fits(withDescription)) {
    return withDescription;
  }
  return page(short);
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
  budget: ResultBudget,
): Promise<string> {
  const issue = await rm.issues.get({ issue_id, include: [...INCLUDES] });
  const input = { issue_id, journals: DEFAULT_JOURNALS };
  const files = (issue.attachments ?? []).toSorted(newestFirst);
  return markdown(await firstPage(rm, lookups, issue, input, budget, false, checklists), files);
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
    ...section("Description", [
      quote(issue.description ?? "") || "(none)",
      ...(issue.description_range === undefined ? [] : ["", overviewLine(issue.description_range)]),
    ]),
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
      lines.push("", `### ${journalHeading(journal)}`, "", ...journalBody(journal));
    }
  }
  return `${lines.join("\n")}\n`;
}

function section(title: string, body: ReadonlyArray<string>): Array<string> {
  return body.length === 0 ? [] : ["", `## ${title}`, "", ...body];
}
