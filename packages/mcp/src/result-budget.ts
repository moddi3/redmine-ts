// Clients limit the size of one tool result: Codex at about 48,000 bytes by default and OpenCode at
// 51,200, and Claude Code saves one over 50,000 characters to a file.

import { withWarning } from "./user-text.ts";
import { isJsonObject } from "./json.ts";
import type { JsonObject } from "./json.ts";

export const DEFAULT_RESULT_BYTES = 32_000;

export const MIN_RESULT_BYTES = 1000;

/** Claude Code saves a longer text result to a file, unless the tool's _meta raises the limit. */
const CLAUDE_CODE_FILE_CHARS = 50_000;

/** The most Claude Code lets `anthropic/maxResultSizeChars` raise it to. */
const CLAUDE_CODE_MAX_CHARS = 500_000;

const UNTRUSTED_WARNING_ROOM = 1000;

export const MAX_RESULT_BYTES: number = CLAUDE_CODE_MAX_CHARS - UNTRUSTED_WARNING_ROOM;

export interface ResultBudget {
  readonly bytes: number;
  size(value: unknown): number;
}

const encoder = new TextEncoder();

export function jsonBytes(value: unknown): number {
  return encoder.encode(JSON.stringify(value)).length;
}

export function resultBudget(bytes: number): ResultBudget {
  return {
    bytes,
    size: (value) => jsonBytes(isJsonObject(value) ? withWarning(value) : value),
  };
}

export function checkResultBytes(bytes: number): void {
  if (!Number.isSafeInteger(bytes) || bytes < MIN_RESULT_BYTES || bytes > MAX_RESULT_BYTES) {
    throw new TypeError(
      `maxResultBytes must be an integer from ${MIN_RESULT_BYTES} to ${MAX_RESULT_BYTES}, as Claude Code keeps at most ${CLAUDE_CODE_MAX_CHARS} characters inline`,
    );
  }
}

export function inlineChars(bytes: number): number | undefined {
  const chars = bytes + UNTRUSTED_WARNING_ROOM;
  return chars > CLAUDE_CODE_FILE_CHARS ? chars : undefined;
}

export function fittingCount<T>(
  budget: ResultBudget,
  count: number,
  buildGrowing: (count: number) => T,
): number {
  const fits = (candidate: number) => budget.size(buildGrowing(candidate)) <= budget.bytes;
  if (count <= 1 || fits(count)) {
    return count;
  }
  let low = 1;
  let high = count;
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

export function fitCount<T>(
  budget: ResultBudget,
  count: number,
  buildGrowing: (count: number) => T,
): T {
  return buildGrowing(fittingCount(budget, count, buildGrowing));
}

export function fitPage(page: JsonObject, budget: ResultBudget): JsonObject {
  const { items, offset } = page;
  if (!Array.isArray(items) || typeof offset !== "number") {
    return page;
  }
  return fitCount(budget, items.length, (count) =>
    count === items.length
      ? page
      : { ...page, items: items.slice(0, count), next_offset: offset + count },
  );
}

export function fitJournals(record: JsonObject, budget: ResultBudget): JsonObject {
  const { journals } = record;
  if (!Array.isArray(journals)) {
    return record;
  }
  return fitCount(budget, journals.length, (count) => {
    const kept: Array<unknown> = journals.slice(journals.length - count);
    const omitted = journals.length - kept.length;
    const [first] = kept;
    return {
      ...record,
      journals: kept,
      journals_omitted: omitted,
      journals_before: omitted > 0 && isJsonObject(first) ? first.id : null,
    };
  });
}
