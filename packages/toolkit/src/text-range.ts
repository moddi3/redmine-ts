import { z } from "zod";
import { jsonBytes } from "./result-budget.ts";
import type { ResultBudget } from "./result-budget.ts";
import { jsonSchema, ToolError } from "./workflow/define.ts";
import type { JsonObject } from "./json.ts";
import type { Schema } from "./tools.ts";

/** Offsets count UTF-16 code units, as JavaScript's `length` does, and never split a surrogate pair. */
export const TextRange: z.ZodObject<{
  offset: z.ZodInt;
  next_offset: z.ZodNullable<z.ZodInt>;
  total_length: z.ZodInt;
  remaining: z.ZodInt;
  uri: z.ZodString;
  hash: z.ZodString;
}> = z.object({
  offset: z.int().describe("Where this part starts in the whole text."),
  next_offset: z.int().nullable().describe("Where the next part starts; null at the end."),
  total_length: z.int().describe("The length of the whole text."),
  remaining: z
    .int()
    .describe("Characters after this part: total_length - next_offset, 0 at the end."),
  uri: z
    .string()
    .describe("The resource that holds the whole text, for text_read or a resource read."),
  hash: z
    .string()
    .describe("Names this version of the whole text; pass it to text_read to notice a change."),
});

export type TextRange<Uri extends string | null = string> = Omit<
  z.output<typeof TextRange>,
  "uri"
> & {
  uri: Uri;
};

export interface WholeText<Uri extends string | null = string> {
  readonly text: string;
  readonly uri: Uri;
  readonly hash: string;
}

const HASH_CHARS = 12;

export async function wholeText<Uri extends string | null>(
  text: string,
  uri: Uri,
): Promise<WholeText<Uri>> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0"));
  return { text, uri, hash: hex.join("").slice(0, HASH_CHARS) };
}

/** The part being paged takes this share of the budget even when the rest of the result fills it, so paging moves on. */
const ROOM_FLOOR = 1 / 4;

/**
 * `build(text, range, false)` when the result fits whole or the part would hold all of it. Otherwise the part from
 * `offset` that fits, with `cut` true. Only a `paged` part takes the floor; another one can come back empty, with
 * `next_offset` at its own offset.
 */
export function cutText<T, Uri extends string | null = string>(
  { text, uri, hash }: WholeText<Uri>,
  offset: number,
  budget: ResultBudget,
  input: string,
  paged: boolean,
  build: (part: string, range: TextRange<Uri>, cut: boolean) => T,
): T {
  if (offset > text.length) {
    throw refused(
      input,
      `${offset} is past the end of the text, which has ${text.length} characters`,
    );
  }
  if (isLow(text, offset) && isHigh(text, offset - 1)) {
    throw refused(input, `${offset} falls inside a character`);
  }
  const fits = (value: T) => budget.size(value) <= budget.bytes;
  const part = (end: number) =>
    build(
      text.slice(offset, end),
      {
        offset,
        next_offset: end < text.length ? end : null,
        total_length: text.length,
        remaining: text.length - end,
        uri,
        hash,
      },
      offset > 0 || end < text.length,
    );
  const rest = text.length - offset;
  const all = part(text.length);
  if (fits(all)) {
    return all;
  }
  let room = longest(rest, (count) => fits(part(offset + count)));
  if (paged) {
    const floor = Math.floor(budget.bytes * ROOM_FLOOR);
    room = Math.max(room, jsonRoom(text, offset, floor));
  } else if (room === 1 && isHigh(text, offset)) {
    room = 0;
  }
  return part(partEnd(text, offset, offset + room));
}

function refused(input: string, detail: string): ToolError {
  const message = `${input} ${detail}. Pass next_offset from an earlier result.`;
  return new ToolError(message, { kind: "invalid_input", detail: message });
}

function longest(count: number, fits: (count: number) => boolean): number {
  let low = 0;
  let high = count + 1;
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (fits(middle)) {
      low = middle;
    } else {
      high = middle;
    }
  }
  return low;
}

/**
 * Where a part from `offset` ends when its text takes at most `bytes` as JSON: at a line break in the second half of
 * the part when one falls there, and never inside a character.
 */
export function endWithin(text: string, offset: number, bytes: number): number {
  return partEnd(text, offset, offset + jsonRoom(text, offset, bytes));
}

function jsonRoom(text: string, offset: number, bytes: number): number {
  return longest(
    text.length - offset,
    (count) => jsonBytes(text.slice(offset, offset + count)) <= bytes,
  );
}

function partEnd(text: string, offset: number, end: number): number {
  const whole = isHigh(text, end - 1) && end > offset + 1 ? end - 1 : end;
  if (whole === offset || whole === text.length) {
    return whole;
  }
  const line = text.lastIndexOf("\n", whole - 1) + 1;
  return line > offset + (whole - offset) / 2 ? line : whole;
}

/** `at`, or one before it when `at` falls inside a surrogate pair. */
export function snap(text: string, at: number): number {
  return at > 0 && at < text.length && isHigh(text, at - 1) ? at - 1 : at;
}

const isHigh = (text: string, at: number) => /[\uD800-\uDBFF]/.test(text.charAt(at));

const isLow = (text: string, at: number) => /[\uDC00-\uDFFF]/.test(text.charAt(at));

/** `record` with the first range of `field` and `<field>_range` beside it, or `record` itself when it fits. */
export async function cutField(
  record: JsonObject,
  field: string,
  uri: string,
  budget: ResultBudget,
): Promise<JsonObject> {
  const text = record[field];
  if (typeof text !== "string") {
    return record;
  }
  return cutText(await wholeText(text, uri), 0, budget, "offset", true, (part, range, cut) =>
    cut ? { ...record, [field]: part, [`${field}_range`]: range } : record,
  );
}

export function rangeOutput(): Schema {
  const { $schema: _, ...schema } = jsonSchema(
    TextRange.describe(
      "Present when the text was cut to fit the result budget: for the next part, call text_read with uri, next_offset as offset, and hash.",
    ),
    "output",
  );
  return schema;
}
