import * as fc from "fast-check";
import { describe, expect, it } from "vite-plus/test";
import { jsonBytes } from "../../src/result-budget.ts";
import { cutTail, cutText, rangeOf, startWithin, wholeText } from "../../src/text-range.ts";
import type { TextRange } from "../../src/text-range.ts";
import { isHigh, isLow } from "../../src/workflows/text-units.ts";
import { longText, settings } from "../../../sdk/tests/properties.ts";

/** Whether `at` falls between the two halves of a surrogate pair. */
const splits = (text: string, at: number): boolean => isHigh(text, at - 1) && isLow(text, at);

const budgetBytes = fc.integer({ min: 120, max: 600 });

describe("cutText", () => {
  it("takes the whole rest without a line cut when the floor holds it", async () => {
    const text = `${"a".repeat(19)}\n`.repeat(10) + "b".repeat(20);
    const budget = { bytes: 1000, size: jsonBytes };
    const filler = "x".repeat(900);
    const { part, range } = cutText(
      await wholeText(text, "redmine://issues/7/description"),
      0,
      budget,
      "offset",
      true,
      (part, range) => ({ filler, part, range }),
    );
    expect(part).toBe(text);
    expect(range).toMatchObject({ next_offset: null, remaining: 0, total_length: 220 });
  });
});

describe("cutTail", () => {
  it("takes a quarter of the budget from a line start when the rest of the result fills it", async () => {
    const text = Array.from({ length: 100 }, (_, n) => `line ${n}`).join("\n");
    const budget = { bytes: 1000, size: jsonBytes };
    const filler = "x".repeat(990);
    const { part, range } = cutTail(
      await wholeText(text, "redmine://attachments/7"),
      budget,
      (part, range) => ({ filler, part, range }),
    );
    expect(jsonBytes(part)).toBeLessThanOrEqual(250);
    expect(jsonBytes(part)).toBeGreaterThan(125);
    expect(part.startsWith("line ")).toBe(true);
    expect(range).toMatchObject({
      offset: text.length - part.length,
      next_offset: null,
      remaining: 0,
    });
  });
});

interface Page {
  readonly text: string;
  readonly range: TextRange;
}

describe("cutText, paging a text from its start", () => {
  async function pages(text: string, bytes: number) {
    const whole = await wholeText(text, "u");
    const budget = { bytes, size: jsonBytes };
    const read: Array<Page> = [];
    let offset: number | null = 0;
    while (offset !== null) {
      const page: Page = cutText(whole, offset, budget, "offset", true, (part, range) => ({
        text: part,
        range,
      }));
      read.push(page);
      offset = page.range.next_offset;
    }
    return { whole, budget, read };
  }

  it("returns pages that join into the text, each one moving on, fitting and whole", async () => {
    await fc.assert(
      fc.asyncProperty(longText, budgetBytes, async (text, bytes) => {
        const { whole, budget, read } = await pages(text, bytes);
        expect(read.map((page) => page.text).join("")).toBe(text);
        let offset = 0;
        for (const page of read) {
          const { range } = page;
          const end = range.next_offset ?? text.length;
          expect(range).toEqual({
            offset,
            next_offset: range.next_offset,
            total_length: text.length,
            remaining: text.length - end,
            uri: "u",
            hash: whole.hash,
          });
          expect(end).toBeGreaterThan(offset);
          expect(splits(text, end)).toBe(false);
          // A part may pass the budget only within the quarter of it that a paged part always gets.
          expect(budget.size(page) <= bytes || jsonBytes(page.text) <= Math.floor(bytes / 4)).toBe(
            true,
          );
          offset = end;
        }
      }),
      settings({ runs: 250, because: "each run pages a whole text, with a cutText call per page" }),
    );
  });

  it("names the same text with the same 12 hex digits", async () => {
    await fc.assert(
      fc.asyncProperty(longText, async (text) => {
        const [first, second] = await Promise.all([wholeText(text, "a"), wholeText(text, "b")]);
        expect(first.hash).toMatch(/^[0-9a-f]{12}$/);
        expect(second.hash).toBe(first.hash);
      }),
      settings(),
    );
  });
});

describe("startWithin", () => {
  it("ends the start of the text within the bytes and never inside a character", async () => {
    await fc.assert(
      fc.property(longText, fc.integer({ min: 8, max: 600 }), (text, bytes) => {
        const end = startWithin(text, bytes);
        expect(jsonBytes(text.slice(0, end))).toBeLessThanOrEqual(bytes);
        expect(splits(text, end)).toBe(false);
      }),
      settings(),
    );
  });
});

describe("cutTail", () => {
  const tail = async (text: string, bytes: number) =>
    cutTail(await wholeText(text, "u"), { bytes, size: jsonBytes }, (part, range) => ({
      text: part,
      range,
    }));

  it("returns a suffix of the text that fits and starts on a whole character", async () => {
    await fc.assert(
      fc.asyncProperty(longText, budgetBytes, async (text, bytes) => {
        const page = await tail(text, bytes);
        const start = text.length - page.text.length;
        expect(text.endsWith(page.text)).toBe(true);
        expect(page.range).toMatchObject({ offset: start, next_offset: null, remaining: 0 });
        expect(splits(text, start)).toBe(false);
        expect(jsonBytes(page) <= bytes || jsonBytes(page.text) <= Math.floor(bytes / 4)).toBe(
          true,
        );
      }),
      settings(),
    );
  });

  it("returns the longest suffix that fits, one byte under, at and over its size", async () => {
    // Without line breaks or surrogate pairs the suffix starts where the budget allows, and from 80 characters on
    // the quarter of the budget that a paged part always gets holds fewer.
    const flat = fc.string({
      unit: fc.constantFrom("a", "é", " ", '"', "\\", "\r"),
      minLength: 220,
      maxLength: 600,
    });
    await fc.assert(
      fc.asyncProperty(flat, fc.integer({ min: 80, max: 200 }), async (text, wanted) => {
        const whole = await wholeText(text, "u");
        const start = text.length - wanted;
        const exact = jsonBytes({
          text: text.slice(start),
          range: rangeOf(whole, start, text.length),
        });
        expect((await tail(text, exact - 1)).text.length).toBeLessThan(wanted);
        expect((await tail(text, exact)).text.length).toBeGreaterThanOrEqual(wanted);
        expect((await tail(text, exact + 1)).text.length).toBeGreaterThanOrEqual(wanted);
      }),
      settings(),
    );
  });
});
