import * as fc from "fast-check";
import { describe, expect, test } from "vite-plus/test";
import { isHigh, isLow, partEnd, partStart, snap } from "../../src/workflows/text-units.ts";
import { settings } from "../../../sdk/tests/properties.ts";

/** Text with surrogate pairs and line breaks. Redmine sends UTF-8, which cannot hold half a pair. */
const text = fc.string({ unit: fc.constantFrom("a", "é", "\n", "😀"), maxLength: 40 });

const withPlace = text.chain((value) =>
  fc.tuple(fc.constant(value), fc.integer({ min: 0, max: value.length })),
);

const withPlaces = text.chain((value) =>
  fc.tuple(
    fc.constant(value),
    fc.integer({ min: 0, max: value.length }),
    fc.integer({ min: 0, max: value.length }),
  ),
);

const between = (value: string, at: number): boolean => isHigh(value, at - 1) && isLow(value, at);

describe("isHigh and isLow", () => {
  test("tell the halves of a surrogate pair by their code unit", async () => {
    await fc.assert(
      fc.property(text, fc.integer({ min: -1, max: 41 }), (value, at) => {
        const unit = value.charCodeAt(at);
        expect(isHigh(value, at)).toBe(unit >= 0xd8_00 && unit <= 0xdb_ff);
        expect(isLow(value, at)).toBe(unit >= 0xdc_00 && unit <= 0xdf_ff);
      }),
      settings(),
    );
  });
});

describe("snap", () => {
  test("moves back one place only from inside a pair, and a second snap keeps it", async () => {
    await fc.assert(
      fc.property(withPlace, ([value, at]) => {
        const snapped = snap(value, at);
        expect(snapped).toBe(at > 0 && at < value.length && isHigh(value, at - 1) ? at - 1 : at);
        expect(between(value, snapped)).toBe(false);
        expect(snap(value, snapped)).toBe(snapped);
      }),
      settings(),
    );
  });
});

describe("partStart", () => {
  test("starts at or after the place asked, never inside a pair", async () => {
    await fc.assert(
      fc.property(withPlace, ([value, at]) => {
        const start = partStart(value, at);
        expect(start).toBeGreaterThanOrEqual(at);
        expect(start).toBeLessThanOrEqual(value.length);
        expect(between(value, start)).toBe(false);
      }),
      settings(),
    );
  });
});

describe("partEnd", () => {
  test("ends after the offset and at or before the place asked, never inside a pair once it can keep one character", async () => {
    await fc.assert(
      fc.property(withPlaces, ([value, a, b]) => {
        const [offset, at] = a <= b ? [a, b] : [b, a];
        // cutText refuses an offset inside a character before it asks for an end.
        fc.pre(!between(value, offset));
        const end = partEnd(value, offset, at);
        expect(end).toBeGreaterThanOrEqual(at > offset ? offset + 1 : offset);
        expect(end).toBeLessThanOrEqual(at);
        // A part of one code unit keeps it, so that paging moves on; cutText never asks for one at a pair.
        if (at !== offset + 1) {
          expect(between(value, end)).toBe(false);
        }
      }),
      settings(),
    );
  });
});
