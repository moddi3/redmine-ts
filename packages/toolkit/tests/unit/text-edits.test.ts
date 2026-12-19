import * as fc from "fast-check";
import { describe, expect, test } from "vite-plus/test";
import { HIDDEN } from "../../src/api-keys.ts";
import { applyEdits, lf } from "../../src/workflows/text-edits.ts";
import { settings } from "../../../sdk/tests/properties.ts";

const lineText = fc.string({
  unit: fc.constantFrom("a", "b", "\n", "\r", "\r\n", "😀"),
  maxLength: 60,
});

describe("lf", () => {
  test("reads a carriage return before a CRLF as a line break of its own", () => {
    expect(lf("\r\r\n")).toBe("\n\n");
  });

  test("reads a lone carriage return as a line break", () => {
    expect(lf("a\rb\r")).toBe("a\nb\n");
  });

  test("reads each CRLF and each lone carriage return as one LF", async () => {
    await fc.assert(
      fc.property(lineText, (text) => lf(text) === asRedmineReads(text)),
      settings(),
    );
  });
});

describe("applyEdits", () => {
  test("keeps a carriage return before a CRLF as a line break in a part the edit leaves alone", () => {
    expect(applyEdits("Intro\r\r\nDetails\r\nmore", [{ old: "more", new: "less" }])).toBe(
      "Intro\n\nDetails\nless",
    );
  });

  test("returns the text with LF when there are no edits", async () => {
    await fc.assert(
      fc.property(lineText, (text) => applyEdits(text, []) === lf(text)),
      settings(),
    );
  });

  test("leaves the text as it was when it replaces each occurrence of old with old", async () => {
    await fc.assert(
      fc.property(
        lineText,
        fc.string({ unit: fc.constantFrom("a", "b", "\n", "😀"), minLength: 1, maxLength: 3 }),
        (text, old) => {
          const shown = lf(text);
          const count = shown.split(old).length - 1;
          fc.pre(count > 0);
          const edit = () => applyEdits(text, [{ old, new: old, count }]);
          if (overlaps(shown, old)) {
            expect(edit).toThrow("overlap");
          } else {
            expect(edit()).toBe(shown);
          }
        },
      ),
      settings(),
    );
  });

  test("refuses an old that overlaps the placeholder", async () => {
    const around = fc.string({ unit: fc.constantFrom("a", "b", "\n"), maxLength: 10 });
    await fc.assert(
      fc.property(
        around,
        around,
        fc.nat({ max: 60 }),
        fc.nat({ max: 60 }),
        (before, after, from, to) => {
          const text = `${before}${HIDDEN}${after}`;
          const end = Math.min(to, text.length);
          fc.pre(from < end && from < before.length + HIDDEN.length && end > before.length);
          expect(() => applyEdits(text, [{ old: text.slice(from, end), new: "x" }])).toThrow(
            HIDDEN,
          );
        },
      ),
      settings(),
    );
  });
});

/** Redmine's Textile reading: `gsub("\r\n", "\n")`, then `tr("\r", "\n")`. */
function asRedmineReads(text: string): string {
  return text.split("\r\n").join("\n").split("\r").join("\n");
}

function overlaps(text: string, old: string): boolean {
  const starts: Array<number> = [];
  for (let at = text.indexOf(old); at !== -1; at = text.indexOf(old, at + 1)) {
    starts.push(at);
  }
  return starts.some((at, n) => n > 0 && at - (starts[n - 1] ?? 0) < old.length);
}
