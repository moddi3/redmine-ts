import * as fc from "fast-check";
import { describe, expect, test } from "vite-plus/test";
import {
  fitJournals,
  fitPage,
  fittingCount,
  jsonBytes,
  resultBudget,
} from "../../src/result-budget.ts";
import type { ResultBudget } from "../../src/result-budget.ts";
import type { JsonObject } from "../../src/json.ts";
import { settings } from "../../../sdk/tests/properties.ts";

const item = fc.record({ id: fc.nat(), notes: fc.string({ maxLength: 120 }) });
const items = fc.array(item, { maxLength: 30 });
const bytes = fc.integer({ min: 50, max: 3000 });

/** The most items, from 1 to `count`, whose result fits, else 1: the answer of trying every count. */
function bruteForce<T>(budget: ResultBudget, count: number, build: (count: number) => T): number {
  if (count <= 1) {
    return count;
  }
  let best = 1;
  for (let kept = 1; kept <= count; kept++) {
    if (budget.size(build(kept)) <= budget.bytes) {
      best = kept;
    }
  }
  return best;
}

describe("fittingCount", () => {
  const prefix = (list: ReadonlyArray<unknown>) => (count: number) => list.slice(0, count);

  test("keeps as many items as trying every count would, and at least one", async () => {
    await fc.assert(
      fc.property(items, bytes, (list, size) => {
        const budget = resultBudget(size);
        const kept = fittingCount(budget, list.length, prefix(list));
        expect(kept).toBe(bruteForce(budget, list.length, prefix(list)));
        expect(kept).toBeGreaterThanOrEqual(Math.min(1, list.length));
      }),
      settings(),
    );
  });

  test("keeps no fewer items for a larger budget", async () => {
    await fc.assert(
      fc.property(items, bytes, bytes, (list, a, b) => {
        const [small, large] = a <= b ? [a, b] : [b, a];
        expect(fittingCount(resultBudget(small), list.length, prefix(list))).toBeLessThanOrEqual(
          fittingCount(resultBudget(large), list.length, prefix(list)),
        );
      }),
      settings(),
    );
  });
});

describe("fitPage", () => {
  test("keeps the first items that fit and points next_offset at the first one it left out", async () => {
    await fc.assert(
      fc.property(items, fc.nat({ max: 10_000 }), bytes, (list, offset, size) => {
        const page: JsonObject = { items: list, offset, next_offset: null };
        const budget = resultBudget(size);
        const fitted = fitPage(page, budget);
        const kept = Array.isArray(fitted.items) ? fitted.items.length : -1;
        const build = (count: number) =>
          count === list.length
            ? page
            : { ...page, items: list.slice(0, count), next_offset: offset + count };
        expect(kept).toBe(bruteForce(budget, list.length, build));
        expect(fitted).toEqual(build(kept));
      }),
      settings(),
    );
  });
});

describe("fitJournals", () => {
  test("keeps the newest journals that fit and names the oldest one it kept as journals_before", async () => {
    await fc.assert(
      fc.property(items, bytes, (journals, size) => {
        const record: JsonObject = { id: 7, journals };
        const budget = resultBudget(size);
        const fitted = fitJournals(record, budget);
        const build = (count: number) => {
          const newest = journals.slice(journals.length - count);
          const omitted = journals.length - count;
          return {
            ...record,
            journals: newest,
            journals_omitted: omitted,
            journals_before: omitted > 0 ? (newest[0]?.id ?? null) : null,
          };
        };
        const kept = Array.isArray(fitted.journals) ? fitted.journals.length : -1;
        expect(kept).toBe(bruteForce(budget, journals.length, build));
        expect(fitted).toEqual(build(kept));
      }),
      settings(),
    );
  });
});

describe("jsonBytes", () => {
  test("counts the UTF-8 bytes of the JSON text", async () => {
    await fc.assert(
      fc.property(fc.jsonValue(), (value) => {
        expect(jsonBytes(value)).toBe(new TextEncoder().encode(JSON.stringify(value)).length);
      }),
      settings(),
    );
  });
});
