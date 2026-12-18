import type { JsonSchema } from "@redmine-ts/sdk/catalog";
import { jsonBytes } from "./result-budget.ts";
import type { ResultBudget } from "./result-budget.ts";
import { invalidInput } from "./workflow/invalid-input.ts";
import type { JsonObject } from "./json.ts";

/** Offsets count UTF-16 code units, as JavaScript's `length` does, and never split a surrogate pair. */
export interface TextWindow {
  readonly offset: number;
  readonly next_offset: number | null;
  readonly total_length: number;
}

const ROOM_FLOOR = 1 / 4;

/**
 * The whole text while `build(text)` fits the budget and `offset` is 0. Otherwise the window from `offset` whose
 * result fits, ending at a line break when one falls in its second half. When the rest of the result leaves less
 * than a quarter of the budget, the window takes a quarter anyway, so each call moves on.
 */
export function windowText<T>(
  text: string,
  offset: number,
  budget: ResultBudget,
  input: string,
  build: (window: string, at: TextWindow | undefined) => T,
): T {
  if (offset > text.length) {
    throw invalidInput(
      `${input} ${offset} is past the end of the text, which has ${text.length} characters`,
    );
  }
  if (isLow(text, offset) && isHigh(text, offset - 1)) {
    throw invalidInput(
      `${input} ${offset} falls inside a character; pass next_offset from an earlier result`,
    );
  }
  const fits = (value: T) => budget.size(value) <= budget.bytes;
  const at = (end: number): TextWindow => ({
    offset,
    next_offset: end < text.length ? end : null,
    total_length: text.length,
  });
  const from = (end: number) => build(text.slice(offset, end), at(end));
  if (offset === 0) {
    const whole = build(text, undefined);
    if (fits(whole)) {
      return whole;
    }
  }
  if (fits(from(text.length))) {
    return from(text.length);
  }
  const floor = Math.floor(budget.bytes * ROOM_FLOOR);
  const room = Math.max(
    longest(text.length - offset, (count) => fits(from(offset + count))),
    longest(
      text.length - offset,
      (count) => jsonBytes(text.slice(offset, offset + count)) <= floor,
    ),
  );
  return from(windowEnd(text, offset, offset + room));
}

/** The largest count from 0 to `count` that `fits`, which holds up to some count and fails after it. */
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

/** Moves `end` back off a surrogate pair, then to the last line break in the window's second half. */
function windowEnd(text: string, offset: number, end: number): number {
  const whole = isHigh(text, end - 1) && end > offset + 1 ? end - 1 : end;
  const line = text.lastIndexOf("\n", whole - 1) + 1;
  return line > offset + (whole - offset) / 2 ? line : whole;
}

const isHigh = (text: string, at: number) => /[\uD800-\uDBFF]/.test(text.charAt(at));

const isLow = (text: string, at: number) => /[\uDC00-\uDFFF]/.test(text.charAt(at));

/** Replaces `record[field]` with a window and adds `<field>_window`, or returns `record` when it fits whole. */
export function windowField(
  record: JsonObject,
  field: string,
  offset: number,
  budget: ResultBudget,
  input: string,
): JsonObject {
  const text = record[field];
  return windowText(typeof text === "string" ? text : "", offset, budget, input, (window, at) =>
    at === undefined ? record : { ...record, [field]: window, [`${field}_window`]: { ...at } },
  );
}

export function offsetInput(field: string): JsonSchema {
  return {
    type: "integer",
    minimum: 0,
    description: `${field}_window.next_offset of the last result, for the next window.`,
  };
}

export function windowOutput(input: string): JsonSchema {
  return {
    type: "object",
    description: `A window over the result budget: pass next_offset as ${input}; null at the end.`,
    properties: {
      offset: { type: "integer" },
      next_offset: { type: ["integer", "null"] },
      total_length: { type: "integer" },
    },
    required: ["offset", "next_offset", "total_length"],
  };
}
