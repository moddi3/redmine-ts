import { checkUploads, VERSIONS } from "@redmine-ts/sdk";
import type { Core, Download, LatestVersion, Listing, Redmine } from "@redmine-ts/sdk";
import { catalog } from "@redmine-ts/sdk/catalog";
import type { CatalogEntry, JsonSchema } from "@redmine-ts/sdk/catalog";
import { z } from "zod";
import { roundHours } from "./hours.ts";
import { portable } from "./portable.ts";
import { fitJournals, fitPage } from "./result-budget.ts";
import type { ResultBudget } from "./result-budget.ts";
import {
  cutField,
  cutText,
  hashOutput,
  rangeOutput,
  wholeText,
  withTextField,
} from "./text-range.ts";
import { descriptionUri, journalUri, notesUri, textLink, wikiUri } from "./text-resources.ts";
import type {
  AdminOnly,
  Annotations,
  Client,
  ResourceLink,
  Schema,
  ToolSpec,
  Write,
} from "./tools.ts";
import { allowWarning } from "./user-text.ts";
import { isJsonObject } from "./json.ts";
import {
  Added,
  CreatedFiles,
  RETURNS_JOURNAL,
  addedResult,
  attachedFiles,
  attachedResult,
  returnsAttachments,
} from "./tools/added-journal.ts";
import { createdNewsFiles, pageFiles, uploadsResult } from "./tools/attached-files.ts";
import { AttachmentEntry, attachmentEntry } from "./tools/attachment-entry.ts";
import { jsonSchema } from "./tools/define.ts";
import {
  AfterWrite,
  afterWriteResult,
  PASS_SEEN_JOURNAL,
  refusingUnseen,
  SEEN_JOURNAL_ID,
} from "./tools/seen-journal.ts";
import { invalidInput } from "./workflows/invalid-input.ts";
import { CHANGE_CAP } from "./workflows/diff.ts";
import { diffOf, FROM_TO_CAP } from "./workflows/journals.ts";
import { filesAttached, withoutFailingTheWrite, writeAndReadBack } from "./workflows/read-back.ts";
import type { WithFiles } from "./workflows/read-back.ts";
import type { JsonObject } from "./json.ts";

const DRAFT = "https://json-schema.org/draft/2020-12/schema";

const HAND_WRITTEN = [
  "issues.transition",
  "attachments.upload",
  "attachments.download",
  "attachments.thumbnail",
] as const satisfies ReadonlyArray<Operation>;

const HAND_WRITTEN_OPERATIONS: ReadonlySet<string> = new Set(HAND_WRITTEN);

function isCatalogTool(entry: Pick<CatalogEntry, "namespace" | "verb">): boolean {
  return !HAND_WRITTEN_OPERATIONS.has(`${entry.namespace}.${entry.verb}`);
}

export const HEAVY_KEYS: ReadonlyArray<string> = [
  "description",
  "notes",
  "text",
  "comments",
  "journals",
  "changesets",
];

export const SHORT_ISSUE: ReadonlyArray<string> = [
  "id",
  "project",
  "tracker",
  "status",
  "assigned_to",
  "subject",
  "updated_on",
];

const SHORT_ITEMS = new Map([["getIssues", SHORT_ISSUE]]);

export const DEFAULT_LIMIT = 25;
export const MAX_LIMIT = 100;

interface ByMethod<M extends Write["method"]> {
  readonly write: { readonly method: M };
  readonly annotations: Annotations;
}

interface MethodDefaults {
  readonly GET: { readonly annotations: Annotations };
  readonly POST: ByMethod<"POST">;
  readonly PUT: ByMethod<"PUT">;
  readonly PATCH: ByMethod<"PATCH">;
  readonly DELETE: ByMethod<"DELETE">;
}

export const BY_METHOD: MethodDefaults = {
  GET: {
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  POST: {
    write: { method: "POST" },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
  },
  // MCP counts an update of existing data as destructive. Redmine adds a journal each time an update
  // carries notes, so an update is not idempotent.
  PUT: {
    write: { method: "PUT" },
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
  },
  PATCH: {
    write: { method: "PATCH" },
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
  },
  DELETE: {
    write: { method: "DELETE" },
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
};

const DESCRIPTION_LIMIT = 999;

const RETURNS_FILE =
  "attachments lists the file as issue_context lists it. Redmine answers 404 when it does not attach the file: its token is unknown or already used, or it refuses the new filename. token comes from attachments_upload, and description is at most 255 characters.";

const PRIORITY = {
  identity: 0,
  effect: 1,
  toolNote: 2,
  spec: 3,
  returns: 4,
  ids: 5,
  paging: 6,
  docs: 7,
} as const;

export const ADMIN_ONLY: ReadonlyMap<string, AdminOnly> = new Map([
  [
    "getUsers",
    {
      withoutAdminKey:
        "To find a user's id and login by name without one, call people_find, or memberships_list and then users_get.",
    },
  ],
  ["createUser", {}],
  ["updateUser", { withoutAdminKey: "my_account_update changes the key's own account." }],
  ["deleteUser", {}],
  [
    "getGroups",
    {
      withoutAdminKey:
        "memberships_list lists the groups in a project, and groups_get reads one by id.",
    },
  ],
  ["createGroup", {}],
  ["updateGroup", {}],
  ["deleteGroup", {}],
  ["addUserToGroup", {}],
  ["removeUsersFromGroup", {}],
  ["removeUserFromGroup", {}],
  [
    "getCustomFields",
    {
      withoutAdminKey: "reference_data with project_id names the project's issue custom fields.",
    },
  ],
  ["archiveProject", {}],
  ["unarchiveProject", {}],
]);

const ID_SOURCES = new Map([
  ["project_id", "projects_list"],
  ["tracker_id", "trackers_list"],
  ["status_id", "issue_statuses_list"],
  ["priority_id", "enumerations_list_issue_priorities"],
  ["activity_id", "enumerations_list_time_entry_activities"],
  ["category_id", "issue_categories_list"],
  ["fixed_version_id", "versions_list"],
  ["assigned_to_id", "memberships_list"],
  ["user_id", "people_find"],
  ["role_ids", "roles_list"],
]);

const JOURNAL_CURSOR = {
  journals_omitted: {
    type: "integer",
    description: "With journals: the older journals left out to fit the result budget.",
  },
  journals_before: {
    type: ["integer", "null"],
    description:
      "With journals: pass to issue_context as journals_before for the journals left out. null when none is.",
  },
} satisfies Readonly<Record<string, JsonSchema>>;

const DIFF_DETAIL: JsonSchema = {
  type: "object",
  properties: {
    property: { type: "string" },
    name: { type: "string" },
    diff: {
      type: "string",
      description: `In place of old_value and new_value for a description on several lines or over ${FROM_TO_CAP} characters, or a custom field on several lines. The changed lines, - old and + new, with one unchanged line around each run, cut to about ${CHANGE_CAP} characters; a long line shows the text around each place it changed, with … for each part left out.`,
    },
    journal_uri: {
      type: "string",
      description:
        "Present when diff leaves anything out: the journal as Markdown with every change in full, for text_read or a resource read.",
    },
  },
  required: ["property", "name", "diff"],
};

const NEWS_FILES_OUTPUT = {
  ...jsonSchema(attachedFiles("the news", "write"), "output").properties,
};

const WIKI_FILES_OUTPUT = {
  ...jsonSchema(
    attachedFiles(
      "the page",
      "write",
      "Redmine also skips a file already attached elsewhere, and answers success.",
    ),
    "output",
  ).properties,
};

const FILE_UNREAD =
  "The file was saved, but reading it back failed. files_list lists the project's files.";

const FILE_OUTPUT = {
  ...jsonSchema(
    z.object({
      attachments: z
        .array(AttachmentEntry)
        .optional()
        .describe(
          "The file, as issue_context lists it, with id for attachments_download. Redmine may change its filename, such as a:b.txt to a_b.txt.",
        ),
      attachments_unread: z
        .string()
        .optional()
        .describe("In place of attachments: why the result cannot show the file."),
    }),
    "output",
  ).properties,
};

const OK: JsonSchema = {
  type: "object",
  properties: { ok: { const: true } },
  required: ["ok"],
  additionalProperties: false,
};

const PAGING = {
  limit: {
    type: "integer",
    minimum: 1,
    maximum: MAX_LIMIT,
    default: DEFAULT_LIMIT,
    description: `Items per page, ${DEFAULT_LIMIT} by default, at most ${MAX_LIMIT}.`,
  },
  offset: {
    type: "integer",
    minimum: 0,
    default: 0,
    description: "Items to skip. Pass the previous result's next_offset.",
  },
  detailed: {
    type: "boolean",
    default: false,
    description: `Keep ${HEAVY_KEYS.join(", ")} in each item. Off by default to keep pages short.`,
  },
} satisfies Readonly<Record<string, Schema>>;

const SHORT_PAGING = {
  ...PAGING,
  detailed: {
    type: "boolean",
    default: false,
    description:
      "Return every item field, description included. Off by default to keep pages short.",
  },
  fields: {
    type: "array",
    items: { type: "string" },
    description:
      'Item fields to add to the short item, such as ["due_date", "spent_hours"]. The tool description names them.',
  },
} satisfies Readonly<Record<string, Schema>>;

const LISTED_FILTER_CONDITION: JsonSchema = {
  anyOf: [
    { type: ["string", "number"] },
    { type: "array", items: { type: ["string", "number"] }, minItems: 1 },
    { type: "object" },
  ],
};

type Namespaces = Omit<Redmine, keyof Core<LatestVersion>>;

type Operation = {
  [N in keyof Namespaces & string]: `${N}.${keyof Namespaces[N] & string}`;
}[keyof Namespaces & string];

/** The catalog's output kind of an operation, read from what its client method returns. */
type OutputKind<O extends Operation> = O extends `${infer N extends keyof Namespaces}.${infer V}`
  ? V extends keyof Namespaces[N]
    ? Namespaces[N][V] extends (...args: never) => infer R
      ? R extends Listing<unknown>
        ? "list"
        : R extends Promise<infer T>
          ? [T] extends [void]
            ? "empty"
            : [T] extends [Download]
              ? "binary"
              : "item"
          : never
      : never
    : never
  : never;

type Built = Pick<ToolSpec, "outputSchema" | "run" | "budgeted" | "returnsRanges"> &
  Partial<Pick<ToolSpec, "inputSchema">>;

interface OperationParts {
  readonly inputSchema: JsonSchema;
  readonly call: (rm: Client, input: JsonObject) => CatalogResult;
}

interface ItemParts {
  readonly output: JsonSchema;
  readonly record: (rm: Client, input: JsonObject) => Promise<Item>;
}

interface Notes {
  readonly notes?: ReadonlyArray<string>;
  /** Where the tool's user_id comes from, in place of people_find. */
  readonly userIdSource?: string;
  readonly idsNote?: string;
}

/** `item` builds an operation that returns a record, `empty` one that returns nothing. */
type Override<K = "item" | "empty"> = Notes & {
  readonly item?: K extends "item" ? (parts: ItemParts) => Built : never;
  readonly empty?: K extends "empty" ? (parts: OperationParts) => Built : never;
};

type Overrides = {
  readonly [O in Exclude<Operation, (typeof HAND_WRITTEN)[number]>]?: Override<OutputKind<O>>;
};

const WIKI_PAGE: Override<"item"> = {
  item: ({ output, record }) => ({
    outputSchema: withProperties(output, {
      text_range: rangeOutput(),
      text_hash: hashOutput(),
    }),
    budgeted: true,
    returnsRanges: true,
    run: async (rm, input, { budget }) => {
      const page = await record(rm, input);
      const uri = wikiUri(String(input.project_id), String(page.title), Number(page.version));
      const cut = await cutField(page, "text", uri, budget);
      return {
        structured: cut,
        extra: cut.text_range === undefined ? [] : [textLink(uri)],
      };
    },
  }),
};

function newsWrite(
  attached: (
    rm: Client,
    input: JsonObject,
    ids: ReadonlyArray<number | undefined>,
    write: () => Promise<void>,
  ) => Promise<JsonObject>,
): Override<"empty"> {
  return {
    empty: ({ call }) => ({
      outputSchema: { $schema: DRAFT, ...withProperties(OK, NEWS_FILES_OUTPUT) },
      run: async (rm, input) => {
        const { uploads = [] } = WithUploads.parse(input);
        const ids = checkUploads(uploads);
        const write = async () => {
          await call(rm, input);
        };
        if (ids.length === 0) {
          await write();
          return { structured: { ok: true } };
        }
        return { structured: { ok: true, ...(await attached(rm, input, ids, write)) } };
      },
    }),
    notes: [returnsAttachments("news_update")],
  };
}

const OVERRIDES: Overrides = {
  "issues.get": {
    item: ({ output, record }) => ({
      outputSchema: issueOutput(output),
      budgeted: true,
      returnsRanges: true,
      run: async (rm, input, { budget }) =>
        cutIssue(
          fitJournals(await withHashes(withDiffs(await record(rm, input), journalUri)), budget),
          budget,
        ),
    }),
    notes: [
      "With include journals, the oldest journals that do not fit in the result budget are left out: journals_omitted counts them, and issue_context with journals_before returns them. A long or multi-line description change, or a multi-line custom field change, comes as a line diff in place of old_value and new_value.",
    ],
  },
  "issues.create": {
    item: ({ output, record }) => ({
      outputSchema: withProperties(output, {
        ...jsonSchema(CreatedFiles, "output").properties,
      }),
      run: async (rm, input) => {
        const { uploads = [], include = [] } = CreateIssueInput.parse(input);
        const ids = checkUploads(uploads);
        const ask = ids.length > 0 && !include.includes("attachments");
        const issue = await record(
          rm,
          ask ? { ...input, include: [...include, "attachments"] } : input,
        );
        // Not parsed: a mismatch would fail a create Redmine already saved, and a retry would duplicate it.
        const files = issue as WithFiles;
        if (ids.length > 0) {
          const added = attachedResult(filesAttached(files, ids));
          const uploaded = new Set(ids);
          const others = ask
            ? []
            : (files.attachments ?? []).filter((file) => !uploaded.has(file.id));
          return {
            structured: {
              ...issue,
              ...added,
              attachments: [...added.attachments, ...others.map(attachmentEntry)],
            },
          };
        }
        return { structured: withAttachmentEntries(issue) };
      },
    }),
    notes: [returnsAttachments("issues_update")],
  },
  "issues.update": {
    empty: ({ inputSchema, call }) => ({
      inputSchema: withProperties(
        inputSchema,
        jsonSchema(z.object({ seen_journal_id: SEEN_JOURNAL_ID }), "input").properties ?? {},
      ),
      outputSchema: {
        $schema: DRAFT,
        ...OK,
        properties: {
          ...OK.properties,
          ...jsonSchema(Added, "output").properties,
          ...jsonSchema(AfterWrite, "output").properties,
        },
      },
      run: async (rm, input, context) => {
        const { seen_journal_id: _, ...update } = input;
        const { issue_id, seen_journal_id: seen, ...sent } = UpdateIssueInput.parse(input);
        const read = await refusingUnseen(rm, context, () =>
          writeAndReadBack(rm, context.lookups, issue_id, { ...sent, seen }, async (expect) => {
            await call(rm, expect === undefined ? update : { ...update, expect });
          }),
        );
        return {
          structured: { ok: true, ...addedResult(read), ...afterWriteResult(read.journals) },
        };
      },
    }),
    notes: [`${PASS_SEEN_JOURNAL} ${RETURNS_JOURNAL}`, returnsAttachments("issues_update")],
  },
  "wiki.get": WIKI_PAGE,
  "wiki.getVersion": WIKI_PAGE,
  "wiki.getStartPage": WIKI_PAGE,
  "wiki.update": {
    item: ({ output, record }) => {
      const { attachments: _, ...pageFields } = output.properties ?? {};
      return {
        // The file fields sit outside anyOf, so the OK branch allows more properties.
        outputSchema: {
          $schema: DRAFT,
          type: "object",
          properties: WIKI_FILES_OUTPUT,
          anyOf: [
            { ...withoutDraft(output), properties: pageFields },
            { ...OK, additionalProperties: true },
          ],
        },
        run: async (rm, input) => {
          const {
            project_id,
            wiki_page_title,
            title,
            uploads = [],
            include = [],
          } = UpdateWikiPageInput.parse(input);
          const ids = checkUploads(uploads);
          if (ids.length === 0) {
            return { structured: withAttachmentEntries(await record(rm, input)) };
          }
          const asked = include.includes("attachments") ? include : [...include, "attachments"];
          // Redmine answers 201 with the new page and its files, and 204 with nothing for a page it updated.
          const page = await record(rm, { ...input, include: asked });
          const read =
            "attachments" in page
              ? (page as WithFiles)
              : await withoutFailingTheWrite(
                  pageFiles(rm, { project_id, wiki_page_title: title ?? wiki_page_title }),
                );
          return { structured: { ...page, ...uploadsResult(read, ids, "the page") } };
        },
      };
    },
    notes: [returnsAttachments("wiki_update")],
  },
  "news.create": newsWrite((rm, input, ids, write) =>
    createdNewsFiles(rm, CreateNewsInput.parse(input), ids, write),
  ),
  "news.update": newsWrite(async (rm, input, ids, write) => {
    const { news_id } = UpdateNewsInput.parse(input);
    await write();
    const read = await withoutFailingTheWrite(rm.news.get({ news_id, include: ["attachments"] }));
    return uploadsResult(read, ids, "the news");
  }),
  "files.create": {
    empty: ({ call }) => ({
      outputSchema: { $schema: DRAFT, ...withProperties(OK, FILE_OUTPUT) },
      run: async (rm, input) => {
        const file = CreateFileInput.parse(input);
        const [id] = checkUploads([file], (_, field) => field ?? "the file");
        await call(rm, input);
        if (id === undefined) {
          return { structured: { ok: true } };
        }
        // Redmine answers 404 when it does not attach the file, so after a 204 the file is attached.
        const attached = await withoutFailingTheWrite(rm.attachments.get({ attachment_id: id }));
        return {
          structured: {
            ok: true,
            ...(attached === undefined
              ? { attachments_unread: FILE_UNREAD }
              : { attachments: [attachmentEntry(attached)] }),
          },
        };
      },
    }),
    notes: [RETURNS_FILE],
  },
  "memberships.create": {
    userIdSource: "users_list with an admin key",
    idsNote:
      "people_find searches only a project's members and an issue's people, so it does not find a user who is not a member yet.",
  },
  "users.update": { userIdSource: "users_list" },
  "users.delete": { userIdSource: "users_list" },
  "groups.addUser": { userIdSource: "users_list" },
  "groups.removeUser": { userIdSource: "users_list" },
};

const BY_OPERATION: ReadonlyMap<string, Override> = new Map(Object.entries(OVERRIDES));

function overrideOf(entry: Pick<CatalogEntry, "namespace" | "verb">): Override {
  return BY_OPERATION.get(`${entry.namespace}.${entry.verb}`) ?? {};
}

export const catalogTools: ReadonlyArray<ToolSpec> = catalog.filter(isCatalogTool).map((entry) => {
  const tool = toolFor(entry);
  const where = entry.inputSchema.properties?.where;
  return {
    ...tool,
    inputSchema: portable(tool.inputSchema),
    outputSchema: allowWarning(portable(tool.outputSchema)),
    ...(where === undefined
      ? {}
      : { listedInputSchema: portable(withFilterTable(tool.inputSchema, where)) }),
  };
});

export const LIST_TOOLS: ReadonlySet<string> = new Set(
  catalog.filter((entry) => isCatalogTool(entry) && entry.output.kind === "list").map(toolName),
);

function toolFor(entry: CatalogEntry): ToolSpec {
  const { annotations } = BY_METHOD[entry.method];
  const operation = `${entry.namespace}.${entry.verb}`;
  const call = (rm: Client, input: JsonObject): CatalogResult => {
    const namespace: unknown = Object.getOwnPropertyDescriptor(rm, entry.namespace)?.value;
    const method = isCatalogNamespace(namespace) ? namespace[entry.verb] : undefined;
    if (method === undefined) {
      throw new TypeError(`The client has no ${operation}`);
    }
    return method(input);
  };
  const list = (rm: Client, input: JsonObject): Listing<Item> => {
    const result = call(rm, input);
    if (!("page" in result)) {
      throw new TypeError(`The client's ${operation} returned no listing`);
    }
    return result;
  };
  const adminOnly = ADMIN_ONLY.get(entry.id);
  const override = overrideOf(entry);
  const common = {
    name: toolName(entry),
    group: snake(entry.namespace),
    title: entry.title,
    description: describeTool(entry, adminOnly),
    annotations: { ...annotations, idempotentHint: entry.safety !== "write" },
    ...(entry.method === "GET" ? {} : { write: { method: entry.method, op: entry.id } }),
    since: entry.since,
    until: entry.until,
    ...(adminOnly === undefined ? {} : { adminOnly }),
  };
  const { output } = entry;
  switch (output.kind) {
    case "list": {
      const short = SHORT_ITEMS.get(entry.id);
      const known = Object.keys(output.schema.properties ?? {});
      const includes = (entry.inputSchema.properties?.include?.items?.enum ?? []).map(String);
      return {
        ...common,
        inputSchema: pagedInput(entry.inputSchema, short),
        outputSchema: pageOutput(output.schema, short),
        budgeted: true,
        run: async (rm, input, { budget }) => ({
          structured: fitPage(
            await listPage(list, rm, input, short && { carries: short, known, includes }),
            budget,
          ),
        }),
      };
    }
    case "item": {
      const record = async (rm: Client, input: JsonObject): Promise<Item> => {
        const result = call(rm, input);
        if ("page" in result) {
          throw new TypeError(`The client's ${operation} returned a listing`);
        }
        return roundHours((await result) ?? { ok: true });
      };
      if (override.item !== undefined) {
        return {
          ...common,
          inputSchema: entry.inputSchema,
          ...override.item({ output: output.schema, record }),
        };
      }
      return {
        ...common,
        inputSchema: entry.inputSchema,
        outputSchema: output.optional
          ? { $schema: DRAFT, type: "object", anyOf: [withoutDraft(output.schema), OK] }
          : output.schema,
        run: async (rm, input) => ({ structured: await record(rm, input) }),
      };
    }
    case "empty":
      if (override.empty !== undefined) {
        return {
          ...common,
          inputSchema: entry.inputSchema,
          ...override.empty({ inputSchema: entry.inputSchema, call }),
        };
      }
      return {
        ...common,
        inputSchema: entry.inputSchema,
        outputSchema: { $schema: DRAFT, ...OK },
        run: async (rm, input) => {
          await call(rm, input);
          return { structured: { ok: true } };
        },
      };
    case "binary":
      throw new Error(`${entry.id} returns a file and needs a hand-written tool`);
  }
}

function withAttachmentEntries(record: Item): Item {
  const { attachments } = record as WithFiles;
  return attachments === undefined
    ? record
    : { ...record, attachments: attachments.map(attachmentEntry) };
}

function withProperties(
  schema: JsonSchema,
  added: Readonly<Record<string, JsonSchema>>,
): JsonSchema {
  return { ...schema, properties: { ...schema.properties, ...added } };
}

function issueOutput(schema: JsonSchema): JsonSchema {
  const journals = schema.properties?.journals;
  const journal = journals?.items;
  const details = journal?.properties?.details;
  const detail = details?.items;
  return withProperties(schema, {
    description_range: rangeOutput(),
    description_hash: hashOutput(),
    ...JOURNAL_CURSOR,
    ...(journal === undefined
      ? {}
      : {
          journals: {
            ...journals,
            items: withProperties(journal, {
              notes_range: rangeOutput(),
              notes_hash: hashOutput(),
              ...(detail === undefined
                ? {}
                : { details: { ...details, items: { anyOf: [detail, DIFF_DETAIL] } } }),
            }),
          },
        }),
  });
}

function journalsOf(record: JsonObject): Array<JsonObject> {
  return Array.isArray(record.journals) ? record.journals.filter(isJsonObject) : [];
}

async function hashOf(text: unknown, uri: string): Promise<string | undefined> {
  return typeof text === "string" && text !== "" ? (await wholeText(text, uri)).hash : undefined;
}

/** `record` with `<field>_hash` beside its description and each journal's notes, so the budget counts them. */
async function withHashes(record: Item): Promise<Item> {
  if (!isJsonObject(record)) {
    return record;
  }
  const id = Number(record.id);
  const [description, notes] = await Promise.all([
    hashOf(record.description, descriptionUri(id)),
    Promise.all(
      journalsOf(record).map((journal) => hashOf(journal.notes, notesUri(id, Number(journal.id)))),
    ),
  ]);
  return {
    ...record,
    ...(description === undefined ? {} : { description_hash: description }),
    ...(Array.isArray(record.journals)
      ? {
          journals: journalsOf(record).map((journal, at) =>
            notes[at] === undefined ? journal : { ...journal, notes_hash: notes[at] },
          ),
        }
      : {}),
  };
}

async function cutIssue(record: Item, budget: ResultBudget) {
  const id = Number(record.id);
  const uri = descriptionUri(id);
  let issue = await cutField(record, "description", uri, budget);
  const links: Array<ResourceLink> = issue.description_range === undefined ? [] : [textLink(uri)];
  const notes = await Promise.all(
    journalsOf(record).map((journal) =>
      typeof journal.notes === "string" && journal.notes !== ""
        ? wholeText(journal.notes, notesUri(id, Number(journal.id)))
        : undefined,
    ),
  );
  for (const [at, whole] of [...notes.entries()].toReversed()) {
    if (budget.size(issue) <= budget.bytes) {
      break;
    }
    if (whole === undefined) {
      continue;
    }
    const start = issue;
    const journals = journalsOf(start);
    issue = cutText(whole, 0, budget, "offset", false, (text, range, cut) =>
      cut
        ? {
            ...start,
            journals: journals.with(
              at,
              withTextField(journals[at] ?? {}, "notes", { text, range }),
            ),
          }
        : start,
    );
    if (issue !== start) {
      links.push(textLink(whole.uri));
    }
  }
  return { structured: issue, extra: links };
}

const Uploads = z
  .array(
    z.looseObject({
      token: z.string().optional(),
      filename: z.string().optional(),
      description: z.string().optional(),
    }),
  )
  .optional();

const UpdateIssueInput = z.looseObject({
  issue_id: z.number(),
  seen_journal_id: z.number().optional(),
  notes: z.string().optional(),
  uploads: Uploads,
});

const CreateIssueInput = z.looseObject({
  include: z.array(z.string()).optional(),
  uploads: Uploads,
});

const ProjectId = z.union([z.number(), z.string()]);

const WithUploads = z.looseObject({ uploads: Uploads });

const CreateNewsInput = z.looseObject({ project_id: ProjectId, title: z.string() });

const UpdateNewsInput = z.looseObject({ news_id: z.number() });

const UpdateWikiPageInput = z.looseObject({
  project_id: ProjectId,
  wiki_page_title: z.string(),
  title: z.string().optional(),
  include: z.array(z.string()).optional(),
  uploads: Uploads,
});

const CreateFileInput = z.looseObject({ token: z.string(), description: z.string().optional() });

type Item = JsonObject;

/** What `rm[namespace][verb](input)` returns for a catalog entry: a record, nothing, or a listing. */
type CatalogResult = Promise<Item | null | undefined> | Listing<Item>;

interface CatalogNamespace {
  readonly [verb: string]: ((input: JsonObject) => CatalogResult) | undefined;
}

const isCatalogNamespace = (value: unknown): value is CatalogNamespace =>
  typeof value === "object" && value !== null;

async function listPage(
  call: (rm: Client, input: JsonObject) => Listing<Item>,
  rm: Client,
  input: JsonObject,
  short:
    | {
        carries: ReadonlyArray<string>;
        known: ReadonlyArray<string>;
        includes: ReadonlyArray<string>;
      }
    | undefined,
): Promise<JsonObject> {
  const {
    limit = DEFAULT_LIMIT,
    offset = 0,
    detailed = false,
    fields = [],
    ...rest
  } = input as { limit?: number; offset?: number; detailed?: boolean; fields?: Array<string> };
  const known = short?.known ?? [];
  const unknown = [...new Set(fields.filter((name) => !known.includes(name)))];
  if (unknown.length > 0) {
    throw invalidInput(
      `unknown item ${unknown.length === 1 ? "field" : "fields"} ${unknown.map((name) => `"${name}"`).join(", ")} in fields, item fields: ${known.join(", ")}`,
    );
  }
  const asked = (rest as { include?: Array<string> }).include ?? [];
  const include = [
    ...new Set([...asked, ...fields.filter((name) => short?.includes.includes(name))]),
  ];
  const shown = (item: Item): Item =>
    detailed
      ? item
      : short === undefined
        ? concise(item)
        : only(item, [...short.carries, ...fields, ...include]);
  const listing = call(rm, include.length === 0 ? rest : { ...rest, include });
  const page = await listing.page({ offset, limit });
  const paged = page.total_count !== undefined;
  const items = paged ? page.items : page.items.slice(offset, offset + limit);
  const total = page.total_count ?? page.items.length;
  const end = offset + items.length;
  return {
    items: roundHours(items.map(shown)),
    total_count: total,
    offset,
    limit,
    next_offset: items.length > 0 && end < total ? end : null,
  };
}

function concise(item: Item): Item {
  return Object.fromEntries(Object.entries(item).filter(([key]) => !HEAVY_KEYS.includes(key)));
}

function only(item: Item, keys: ReadonlyArray<string>): Item {
  return Object.fromEntries(Object.entries(item).filter(([key]) => keys.includes(key)));
}

function pagedInput(schema: JsonSchema, short: ReadonlyArray<string> | undefined): JsonSchema {
  const kept = Object.entries(schema.properties ?? {}).filter(
    ([key]) => key !== "pageSize" && key !== "paging",
  );
  return {
    ...schema,
    properties: { ...Object.fromEntries(kept), ...(short === undefined ? PAGING : SHORT_PAGING) },
  };
}

function pageOutput(item: JsonSchema, short: ReadonlyArray<string> | undefined): JsonSchema {
  const count: JsonSchema = { type: "integer", minimum: 0 };
  return {
    $schema: DRAFT,
    type: "object",
    properties: {
      items: {
        type: "array",
        items: {
          ...withoutDraft(item),
          required: (item.required ?? []).filter((key) =>
            short === undefined ? !HEAVY_KEYS.includes(key) : short.includes(key),
          ),
        },
      },
      total_count: count,
      offset: count,
      limit: count,
      next_offset: { type: ["integer", "null"], minimum: 0 },
    },
    required: ["items", "total_count", "offset", "limit", "next_offset"],
    additionalProperties: false,
  };
}

function withoutDraft(schema: JsonSchema): JsonSchema {
  return Object.fromEntries(Object.entries(schema).filter(([key]) => key !== "$schema"));
}

function withFilterTable(schema: JsonSchema, where: JsonSchema): JsonSchema {
  const filters = [
    ...Object.entries(where.properties ?? {}),
    ...Object.entries(where.patternProperties ?? {}).map(
      ([pattern, filter]) => [patternFilterName(pattern), filter] as const,
    ),
  ];
  const rows = filters.map(([name, filter]) => ({
    operators: operatorsOf(filter).join(", "),
    line: filterLine(name, filter.description ?? ""),
  }));
  const sections = Map.groupBy(rows, (row) => row.operators);
  const table = [...sections].flatMap(([operators, section]) => [
    `Takes ${operators}:`,
    ...section.map((row) => row.line),
  ]);
  const legend = `${where.description} Each line is name | value | what it filters, under the operators it takes.`;
  return {
    ...schema,
    properties: {
      ...schema.properties,
      where: {
        description: [legend, ...table].join("\n"),
        type: "object",
        additionalProperties: LISTED_FILTER_CONDITION,
      },
    },
  };
}

export function patternFilterName(pattern: string): string {
  return pattern.slice(1, -1).replace(String.raw`\d+`, "<id>");
}

function filterLine(name: string, description: string): string {
  const [summary = "", ...lines] = description.split("\n");
  const value = lines.find((line) => line.startsWith("Value: "))?.slice("Value: ".length, -1) ?? "";
  const [first = "", ...rest] = summary
    .replace(/^Filter by /, "")
    .replace(/ Undocumented$/, "")
    .replace(/\.$/, "")
    .split(". ");
  const spoken = name.replaceAll(/[_.]/g, " ");
  const repeats = [spoken, spoken.replace(/ id$/, "")].includes(first.toLowerCase());
  const about = (repeats ? rest : [first, ...rest]).join(". ");
  return [name, value, about].join(" | ").replace(/( \| )+$/, "");
}

function operatorsOf(filter: JsonSchema): Array<string> {
  return (filter.anyOf ?? [])
    .flatMap((form) => form.required ?? [])
    .filter((name) => name !== "raw");
}

function fieldNames(schema: JsonSchema, omit: ReadonlyArray<string> = []): string {
  const keys = Object.keys(schema.properties ?? {}).filter((key) => !omit.includes(key));
  return keys.length > 12
    ? `${keys.slice(0, 12).join(", ")} and ${keys.length - 12} more`
    : keys.join(", ");
}

export function describeTool(entry: CatalogEntry, adminOnly: AdminOnly | undefined): string {
  const { output } = entry;
  const returns = ((): string => {
    switch (output.kind) {
      case "list": {
        const page =
          "Returns one page, {items, total_count, offset, limit, next_offset}. Call again with offset = next_offset until it is null.";
        const short = SHORT_ITEMS.get(entry.id);
        if (short === undefined) {
          return `${page} Items omit ${HEAVY_KEYS.join(", ")} unless detailed is true. Item fields: ${fieldNames(output.schema, HEAVY_KEYS)}.`;
        }
        const more = Object.keys(output.schema.properties ?? {}).filter(
          (key) => !short.includes(key),
        );
        return `${page} Items carry only ${short.join(", ")}, and what include names. fields adds any of ${more.join(", ")}. detailed: true returns every field.`;
      }
      case "item":
        return `Returns the ${entry.method === "POST" ? "created " : ""}record: ${fieldNames(output.schema)}.${output.optional ? " Returns {ok: true} when Redmine sends no body." : ""}`;
      case "empty":
      case "binary":
        return "Returns {ok: true}.";
    }
  })();
  const effect =
    entry.method === "DELETE"
      ? "Deletes permanently. Redmine has no undo."
      : entry.method === "PUT" || entry.method === "PATCH"
        ? "Changes only the fields you pass."
        : "";
  const inputs = {
    ...entry.inputSchema.properties,
    ...entry.inputSchema.properties?.where?.properties,
  };
  const { notes = [], userIdSource, idsNote = "" } = overrideOf(entry);
  const ids = [...ID_SOURCES].flatMap(([key, source]) =>
    key in inputs ? [`${key} from ${(key === "user_id" && userIdSource) || source}`] : [],
  );
  const version = [
    entry.since !== VERSIONS[0] ? `Needs Redmine ${entry.since} or newer.` : "",
    entry.until !== null ? `Removed after Redmine ${entry.until}.` : "",
  ];
  const said = adminOnly === undefined ? [entry.title] : [entry.title, "Requires an administrator"];
  const spec = sentences(entry.description).filter(
    (sentence) => !said.some((text) => restates(sentence, text)),
  );
  const parts: Array<{ text: string; priority: number }> = [
    { text: `${entry.title}.`, priority: PRIORITY.identity },
    {
      text:
        adminOnly === undefined
          ? ""
          : `Needs an admin key. ${adminOnly.withoutAdminKey ?? ""}`.trimEnd(),
      priority: PRIORITY.identity,
    },
    ...spec.map((text) => ({ text, priority: PRIORITY.spec })),
    { text: effect, priority: PRIORITY.effect },
    { text: returns, priority: PRIORITY.returns },
    ...notes.map((text) => ({ text, priority: PRIORITY.toolNote })),
    {
      text: output.kind === "list" ? "A large page may end before limit; follow next_offset." : "",
      priority: PRIORITY.paging,
    },
    { text: ids.length > 0 ? `Ids, not names: ${ids.join(", ")}.` : "", priority: PRIORITY.ids },
    { text: idsNote, priority: PRIORITY.toolNote },
    ...version.map((text) => ({ text, priority: PRIORITY.effect })),
    { text: entry.docsUrl ? `Docs: ${entry.docsUrl}` : "", priority: PRIORITY.docs },
  ].filter((part) => part.text !== "");
  const kept = new Set<(typeof parts)[number]>();
  let length = -1;
  for (const part of [...parts].sort((a, b) => a.priority - b.priority)) {
    if (length + 1 + part.text.length > DESCRIPTION_LIMIT) {
      continue;
    }
    kept.add(part);
    length += 1 + part.text.length;
  }
  const text = parts.flatMap((part) => (kept.has(part) ? [part.text] : []));
  return text.length > 0 ? text.join(" ") : `${entry.title}.`.slice(0, DESCRIPTION_LIMIT);
}

function sentences(text: string): Array<string> {
  return text
    .replaceAll(/\s+/g, " ")
    .trim()
    .split(/(?<=\.) (?=[A-Z`])/)
    .filter((sentence) => sentence !== "");
}

function stem(word: string): string {
  return word.toLowerCase().replace(/s$/, "");
}

function restates(sentence: string, text: string): boolean {
  const said = new Set(text.split(/\W+/).map(stem));
  const words = sentence.split(/\W+/).filter((word) => word !== "");
  return words.filter((word) => !said.has(stem(word))).length <= 1;
}

export function toolName(entry: Pick<CatalogEntry, "namespace" | "verb">): string {
  return `${snake(entry.namespace)}_${snake(entry.verb)}`;
}

function snake(name: string): string {
  return name.replaceAll(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}

const RawDetail = z.object({
  property: z.string(),
  name: z.string(),
  old_value: z.string().nullable(),
  new_value: z.string().nullable(),
});

function withDiffs(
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
