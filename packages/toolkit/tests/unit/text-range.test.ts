import { describe, expect, it } from "vite-plus/test";
import { jsonBytes } from "../../src/result-budget.ts";
import { cutText, wholeText } from "../../src/text-range.ts";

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
