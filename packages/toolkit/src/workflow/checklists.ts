import { RedmineError } from "@redmine-ts/sdk";
import type { Access } from "@redmine-ts/sdk";
import { z } from "zod";
import { BY_METHOD } from "../catalog-tools.ts";
import { allows } from "../tools.ts";
import type { Client, ToolSpec } from "../tools.ts";
import { defineTool, ToolError } from "./define.ts";
import { invalidInput } from "./invalid-input.ts";

export const CHECKLISTS_GROUP = "checklists";

export const ChecklistItem: z.ZodObject<{
  id: z.ZodInt;
  subject: z.ZodString;
  is_done: z.ZodBoolean;
  is_section: z.ZodBoolean;
}> = z.object({
  id: z.int(),
  subject: z.string(),
  is_done: z.boolean(),
  is_section: z.boolean(),
});

type Item = z.output<typeof ChecklistItem>;

const StoredItem = z.looseObject({
  id: z.int(),
  subject: z.string(),
  is_done: z.boolean(),
  is_section: z.boolean().default(false),
  position: z.number().nullable().optional(),
});

type Stored = z.output<typeof StoredItem>;

const ChecklistResponse = z.looseObject({ checklists: z.array(StoredItem) });

async function readChecklist(rm: Client, issueId: number): Promise<ReadonlyArray<Stored>> {
  const response = await rm.request({ method: "GET", path: checklistPath(issueId) });
  const parsed = ChecklistResponse.safeParse(response);
  if (!parsed.success) {
    throw new ToolError(
      `${checklistPath(issueId)} answered JSON without the checklists list that RedmineUP Checklists returns.`,
      { kind: "unexpected_response", issue_id: issueId },
    );
  }
  return parsed.data.checklists;
}

const checklistPath = (issueId: number) => `issues/${issueId}/checklists.json`;

const shown = ({ id, subject, is_done, is_section }: Stored): Item => ({
  id,
  subject,
  is_done,
  is_section,
});

const FORBIDDEN = (issueId: number) =>
  `The key's user may not read the checklist of issue ${issueId}: that takes View checklist (view_checklists) in the issue's project.`;

const NOT_INSTALLED = (issueId: number) =>
  `Redmine answered 404 for ${checklistPath(issueId)}, so the RedmineUP Checklists plugin is not installed, though the plugins setting names checklists.`;

/**
 * For issue_context, which has read the issue already, so a 404 can only mean the plugin is missing.
 * Throws what is not a RedmineError, such as an abort.
 */
export async function checklistOf(
  rm: Client,
  issueId: number,
): Promise<{ checklist: Array<Item> } | { checklist_unavailable: string }> {
  try {
    return { checklist: (await readChecklist(rm, issueId)).map(shown) };
  } catch (error) {
    if (RedmineError.is(error, "forbidden")) {
      return { checklist_unavailable: FORBIDDEN(issueId) };
    }
    if (RedmineError.is(error, "not_found")) {
      return { checklist_unavailable: NOT_INSTALLED(issueId) };
    }
    if (RedmineError.is(error) || error instanceof ToolError) {
      return { checklist_unavailable: error.message };
    }
    throw error;
  }
}

const Subject = z
  .string()
  .max(1000)
  .regex(/\S/)
  .describe("The item's text, up to 1,000 characters.");

const Position = z
  .int()
  .positive()
  .describe(
    "The item's place in the checklist after this call, 1 for the top. A place past the end puts it last.",
  );

const IsSection = z
  .boolean()
  .describe("true makes the item a section header, which groups the items below it.");

const Input = z.strictObject({
  issue_id: z.int().positive().describe("The issue id, 123 for #123."),
  add: z
    .array(
      z.strictObject({
        subject: Subject,
        is_done: z.boolean().default(false),
        is_section: IsSection.default(false),
        position: Position.optional(),
      }),
    )
    .default([])
    .describe("New items. Without position, each goes to the bottom, in this order."),
  change: z
    .array(
      z.strictObject({
        id: z.int().positive().describe("The item's id, from checklist."),
        subject: Subject.optional(),
        is_done: z.boolean().optional().describe("true ticks the item, false unticks it."),
        is_section: IsSection.optional(),
        position: Position.optional(),
      }),
    )
    .default([])
    .describe("Existing items to rename, tick, untick, turn into or out of a section, or move."),
  delete: z.array(z.int().positive()).default([]).describe("Ids of items to delete."),
});

type ChecklistInput = z.output<typeof Input>;

type Entry = Readonly<Record<string, string | number | boolean>>;

/** An existing item, or the index in `add` of a new one. */
type Slot = Stored | number;

/**
 * The plugin's `checklists_attributes`. On an existing issue it must be an object keyed by index, as
 * Redmine answers 500 to an array, and every entry for an existing item names its subject again, as
 * the plugin's `reject_if` drops an entry without one. Positions are rewritten only when the call
 * places an item, since the plugin neither shifts the other items nor honors a taken position.
 */
function checklistAttributes(
  before: ReadonlyArray<Stored>,
  { add, change, delete: removed }: ChecklistInput,
): Record<string, Entry> {
  const changes = new Map(change.map((item) => [item.id, item]));
  const placing = [...add, ...change].some((item) => item.position !== undefined);
  const positions = new Map<Slot, number>();
  if (placing) {
    const placed: Array<{ slot: Slot; position: number }> = [
      ...before.flatMap((item) => {
        const position = changes.get(item.id)?.position;
        return position === undefined ? [] : [{ slot: item, position }];
      }),
      ...add.flatMap(({ position }, index) =>
        position === undefined ? [] : [{ slot: index, position }],
      ),
    ].toSorted((a, b) => a.position - b.position);
    const moving = new Set(placed.map(({ slot }) => slot));
    const order: Array<Slot> = before.filter(
      (item) => !removed.includes(item.id) && !moving.has(item),
    );
    for (const { slot, position } of placed) {
      order.splice(position - 1, 0, slot);
    }
    order.push(...add.flatMap((item, index) => (item.position === undefined ? [index] : [])));
    for (const [at, slot] of order.entries()) {
      positions.set(slot, at + 1);
    }
  }
  const entries: Array<Entry> = [
    ...before.flatMap((item): Array<Entry> => {
      if (removed.includes(item.id)) {
        return [{ id: item.id, _destroy: true }];
      }
      const { id: _, position: __, ...changed } = changes.get(item.id) ?? {};
      const position = positions.get(item);
      const moved = position !== undefined && position !== item.position;
      if (!changes.has(item.id) && !moved) {
        return [];
      }
      return [
        {
          id: item.id,
          subject: item.subject,
          ...changed,
          ...(moved ? { position } : {}),
        },
      ];
    }),
    ...add.map(({ position: _, ...item }, index) => {
      const position = positions.get(index);
      return position === undefined ? item : { ...item, position };
    }),
  ];
  return Object.fromEntries(entries.map((entry, index) => [String(index), entry]));
}

/** The plugin answers 204 to changes it drops, such as any change by a user without its permissions. */
function unapplied(
  before: ReadonlyArray<Stored>,
  after: ReadonlyArray<Stored>,
  { add, change, delete: removed }: ChecklistInput,
): Array<string> {
  const known = new Set(before.map((item) => item.id));
  const added = after.filter((item) => !known.has(item.id));
  const byId = new Map(after.map((item) => [item.id, item]));
  return [
    ...add.flatMap(({ subject }) => {
      const at = added.findIndex((item) => item.subject === subject);
      if (at === -1) {
        return [`add "${subject}"`];
      }
      added.splice(at, 1);
      return [];
    }),
    ...change.flatMap(({ id, position: _, ...fields }) => {
      const item = byId.get(id);
      const applied =
        item !== undefined && Object.entries(fields).every(([key, value]) => item[key] === value);
      return applied ? [] : [`change of item ${id}`];
    }),
    ...removed.flatMap((id) => (byId.has(id) ? [`delete of item ${id}`] : [])),
  ];
}

const DELETES: Readonly<Record<Access, string>> = {
  full: "Redmine has no undo for delete.",
  "no-delete": "This server's no-delete access mode refuses delete.",
  "read-only": "This server is read-only and refuses this tool.",
};

export function checklistsUpdateTool(access: Access): ToolSpec {
  return defineTool({
    name: "checklists_update",
    title: "Change an issue's checklist",
    group: CHECKLISTS_GROUP,
    plugin: "checklists",
    description: [
      "Changes the checklist of an issue, from the RedmineUP Checklists plugin, in one call: add items; rename, tick, untick or move them by id; delete them.",
      "Item ids come from checklist in issue_context, or in this tool's last result.",
      "position is an item's place after the call, 1 for the top; without it a new item goes to the bottom.",
      "is_section: true makes an item a section header for the items below it.",
      "Returns {issue_id, checklist}: every item in order, as Redmine has them after the change.",
      "The plugin writes no journal for checklist changes, so the issue's history will not show this one.",
      "Needs View checklist, and Edit checklist items or Done checklist items, in the issue's project.",
      DELETES[access],
    ].join(" "),
    input: Input,
    output: z.object({
      issue_id: z.int(),
      checklist: z
        .array(ChecklistItem)
        .describe("Every item of the issue's checklist after the change, top first."),
    }),
    tier: "write",
    annotations: { ...BY_METHOD.PUT.annotations, idempotentHint: false },
    run: async (rm, input, { access: mode }) => {
      const { issue_id, add, change, delete: removed } = input;
      if (add.length + change.length + removed.length === 0) {
        throw invalidInput("give at least one item in add, change or delete");
      }
      if (mode !== "full" && (removed.length > 0 || !allows(mode, "write"))) {
        throw new RedmineError({
          kind: "access_denied",
          access: mode,
          method: "PUT",
          ...(allows(mode, "write") ? { deletes: "delete removes checklist items" } : {}),
        });
      }
      const named = [...change.map((item) => item.id), ...removed];
      const twice = named.find((id, at) => named.indexOf(id) !== at);
      if (twice !== undefined) {
        throw invalidInput(`item ${twice} appears more than once in change and delete`);
      }
      const before = await readBeforeWriting(rm, issue_id);
      const unknown = named.filter((id) => !before.some((item) => item.id === id));
      if (unknown.length > 0) {
        throw new ToolError(
          `Issue ${issue_id} has no checklist item ${unknown.join(" or ")}. Nothing was changed. checklist holds the items it has.`,
          { kind: "unknown_item", issue_id, item_ids: unknown, checklist: before.map(shown) },
        );
      }
      await rm.request({
        method: "PUT",
        path: `issues/${issue_id}.json`,
        body: { issue: { checklists_attributes: checklistAttributes(before, input) } },
      });
      const after = await readChecklist(rm, issue_id);
      const missed = unapplied(before, after, input);
      if (missed.length > 0) {
        const none = missed.length === add.length + change.length + removed.length;
        throw new ToolError(
          none
            ? `Redmine accepted the update of issue ${issue_id} but changed no checklist item. The plugin drops checklist changes from a user without Edit checklist items (edit_checklists) or Done checklist items (done_checklists) in the issue's project.`
            : `Redmine did not apply ${missed.join(", ")} on issue ${issue_id}; the rest changed. checklist holds the items as they are now.`,
          { kind: "not_applied", issue_id, not_applied: missed, checklist: after.map(shown) },
        );
      }
      return { structured: { issue_id, checklist: after.map(shown) } };
    },
  });
}

async function readBeforeWriting(rm: Client, issueId: number): Promise<ReadonlyArray<Stored>> {
  try {
    return await readChecklist(rm, issueId);
  } catch (error) {
    if (RedmineError.is(error, "forbidden")) {
      throw new ToolError(`${FORBIDDEN(issueId)} Nothing was changed.`, error.toJSON());
    }
    if (RedmineError.is(error, "not_found")) {
      await rm.issues.get({ issue_id: issueId });
      throw new ToolError(`${NOT_INSTALLED(issueId)} Nothing was changed.`, error.toJSON());
    }
    throw error;
  }
}
