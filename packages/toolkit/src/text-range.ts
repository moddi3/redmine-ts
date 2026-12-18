import { z } from "zod";
import { jsonBytes } from "./result-budget.ts";
import type { ResultBudget } from "./result-budget.ts";
import { jsonSchema } from "./tools/define.ts";
import { ToolError } from "./workflows/errors.ts";
import type { JsonObject } from "./json.ts";
import type { Schema } from "./tools.ts";
import { isHigh, isLow, longest, partEnd, partStart, snap } from "./workflows/text-units.ts";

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

/** A part of a whole text, with the range that places it there. */
export interface TextPart<Uri extends string | null = string> {
  readonly text: string;
  readonly range: TextRange<Uri>;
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
  whole: WholeText<Uri>,
  offset: number,
  budget: ResultBudget,
  input: string,
  paged: boolean,
  build: (part: string, range: TextRange<Uri>, cut: boolean) => T,
): T {
  const { text } = whole;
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
    build(text.slice(offset, end), rangeOf(whole, offset, end), offset > 0 || end < text.length);
  const rest = text.length - offset;
  const all = part(text.length);
  if (fits(all)) {
    return all;
  }
  let room = longest(rest, (count) => fits(part(offset + count)));
  if (paged) {
    room = Math.max(
      room,
      floorRoom(budget, rest, (count) => text.slice(offset, offset + count)),
    );
  } else if (room === 1 && isHigh(text, offset)) {
    room = 0;
  }
  return part(partEnd(text, offset, offset + room));
}

/**
 * The last part of the text that fits, with the floor of a paged part. It starts at a line start when one falls in
 * its first half, as `cutText` ends a part at a line break.
 */
export function cutTail<T, Uri extends string | null = string>(
  whole: WholeText<Uri>,
  budget: ResultBudget,
  build: (part: string, range: TextRange<Uri>) => T,
): T {
  const { text } = whole;
  const fits = (value: T) => budget.size(value) <= budget.bytes;
  const part = (start: number) => build(text.slice(start), rangeOf(whole, start, text.length));
  const all = part(0);
  if (fits(all)) {
    return all;
  }
  const room = Math.max(
    longest(text.length, (count) => fits(part(text.length - count))),
    floorRoom(budget, text.length, (count) => text.slice(text.length - count)),
  );
  return part(partStart(text, text.length - room));
}

export function rangeOf<Uri extends string | null>(
  { text, uri, hash }: WholeText<Uri>,
  offset: number,
  end: number,
): TextRange<Uri> {
  return {
    offset,
    next_offset: end < text.length ? end : null,
    total_length: text.length,
    remaining: text.length - end,
    uri,
    hash,
  };
}

function floorRoom(budget: ResultBudget, count: number, slice: (count: number) => string): number {
  return jsonRoom(Math.floor(budget.bytes * ROOM_FLOOR), count, slice);
}

function jsonRoom(bytes: number, count: number, slice: (count: number) => string): number {
  return longest(count, (n) => jsonBytes(slice(n)) <= bytes);
}

function refused(input: string, detail: string): ToolError {
  const message = `${input} ${detail}. Pass next_offset from an earlier result.`;
  return new ToolError(message, { kind: "invalid_input", detail: message });
}

/**
 * Where the start of `text` that takes at most `bytes` as JSON ends: at a line break in its second half when one falls
 * there, and never inside a character.
 */
export function startWithin(text: string, bytes: number): number {
  return partEnd(
    text,
    0,
    jsonRoom(bytes, text.length, (count) => text.slice(0, snap(text, count))),
  );
}

type WithText<R, F extends string> = R & { readonly [K in `${F}_hash`]?: string } & {
  readonly [K in `${F}_range`]?: TextRange;
};

/**
 * `record` with `field` whole beside `<field>_hash`, or with the part in `field` and `<field>_range` in place of any
 * `<field>_hash`. `field` keeps its place in `record`, and a new `<field>_hash` or `<field>_range` comes last.
 */
export function withText<R extends object, F extends string>(
  record: R,
  field: F,
  shown: WholeText | TextPart,
): WithText<R, F>;
export function withText(
  record: JsonObject,
  field: string,
  shown: WholeText | TextPart,
): JsonObject {
  if ("range" in shown) {
    const { [`${field}_hash`]: _, ...rest } = record;
    return { ...rest, [field]: shown.text, [`${field}_range`]: shown.range };
  }
  return { ...record, [field]: shown.text, [`${field}_hash`]: shown.hash };
}

/**
 * `record` with `field` as `withText` sets it, cut to its first range when the whole does not fit. An empty text gets
 * neither.
 */
export async function cutField(
  record: JsonObject,
  field: string,
  uri: string,
  budget: ResultBudget,
): Promise<JsonObject> {
  const text = record[field];
  if (typeof text !== "string" || text === "") {
    return record;
  }
  const whole = await wholeText(text, uri);
  return cutText(whole, 0, budget, "offset", true, (part, range, cut) =>
    withText(record, field, cut ? { text: part, range } : whole),
  );
}

export const TEXT_HASH =
  "Present when the text came whole: names this version of it, as hash in a <field>_range does.";

export const TEXT_RANGE =
  "Present when the text was cut to fit the result budget: for the next part, call text_read with uri, next_offset as offset, and hash.";

export function hashOutput(): Schema {
  return { type: "string", description: TEXT_HASH };
}

export function rangeOutput(): Schema {
  const { $schema: _, ...schema } = jsonSchema(TextRange.describe(TEXT_RANGE), "output");
  return schema;
}
