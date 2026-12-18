import type { JsonSchema } from "@redmine-ts/sdk/catalog";
import { jsonBytes } from "./result-budget.ts";
import type { ResultBudget } from "./result-budget.ts";
import { ToolError } from "./workflow/define.ts";
import type { JsonObject } from "./json.ts";

/** Offsets count UTF-16 code units, as JavaScript's `length` does, and never split a surrogate pair. */
export interface TextWindow {
  readonly offset: number;
  readonly next_offset: number | null;
  readonly total_length: number;
}

/** The window being paged takes this share of the budget even when the rest of the result fills it, so paging moves on. */
const ROOM_FLOOR = 1 / 4;

/**
 * `text` whole, as `build(text, undefined)`, when the result fits or the window would hold all of it. Otherwise the
 * window from `offset` that fits. Only a `paged` window takes the floor; another one can come back empty, with
 * `next_offset` at its own offset.
 */
export function windowText<T>(
  text: string,
  offset: number,
  budget: ResultBudget,
  input: string,
  paged: boolean,
  build: (window: string, at: TextWindow | undefined) => T,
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
  const window = (end: number) =>
    offset === 0 && end === text.length
      ? build(text, undefined)
      : build(text.slice(offset, end), {
          offset,
          next_offset: end < text.length ? end : null,
          total_length: text.length,
        });
  const rest = text.length - offset;
  const all = window(text.length);
  if (fits(all)) {
    return all;
  }
  let room = longest(rest, (count) => fits(window(offset + count)));
  if (paged) {
    const floor = Math.floor(budget.bytes * ROOM_FLOOR);
    room = Math.max(
      room,
      longest(rest, (count) => jsonBytes(text.slice(offset, offset + count)) <= floor),
    );
  } else if (room === 1 && isHigh(text, offset)) {
    room = 0;
  }
  return window(windowEnd(text, offset, offset + room));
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

function windowEnd(text: string, offset: number, end: number): number {
  const whole = isHigh(text, end - 1) && end > offset + 1 ? end - 1 : end;
  if (whole === offset) {
    return offset;
  }
  const line = text.lastIndexOf("\n", whole - 1) + 1;
  return line > offset + (whole - offset) / 2 ? line : whole;
}

const isHigh = (text: string, at: number) => /[\uD800-\uDBFF]/.test(text.charAt(at));

const isLow = (text: string, at: number) => /[\uDC00-\uDFFF]/.test(text.charAt(at));

export function windowField(
  record: JsonObject,
  field: string,
  offset: number,
  budget: ResultBudget,
  input: string,
): JsonObject {
  const text = record[field];
  if (typeof text !== "string") {
    return record;
  }
  return windowText(text, offset, budget, input, true, (window, at) =>
    at === undefined ? record : { ...record, [field]: window, [`${field}_window`]: at },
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
