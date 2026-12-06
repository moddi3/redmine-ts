import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, test } from "vite-plus/test";

const toolkit = resolve(import.meta.dirname, "../..");
const repo = resolve(toolkit, "../..");
const examples = readdirSync(resolve(toolkit, "examples"))
  .filter((name) => name.endsWith(".ts"))
  .map((name) => readFileSync(resolve(toolkit, "examples", name), "utf8"));

const pages = [
  "packages/toolkit/README.md",
  ...readdirSync(resolve(repo, "docs/toolkit"))
    .filter((name) => name.endsWith(".md"))
    .map((name) => `docs/toolkit/${name}`),
];

const tsBlocks = (page: string): Array<string> =>
  [...readFileSync(resolve(repo, page), "utf8").matchAll(/^```ts\n([\s\S]*?)^```$/gm)].map(
    ([, code]) => code ?? "",
  );

describe("toolkit documentation", () => {
  test("finds code on the pages", () => {
    expect(pages.flatMap(tsBlocks).length).toBeGreaterThan(1);
  });

  test.each(pages)(
    "every ts block in %s is a verbatim excerpt of a typechecked example",
    (page) => {
      const drifted = tsBlocks(page).filter(
        (code) => !examples.some((example) => example.includes(code)),
      );
      expect(drifted).toEqual([]);
    },
  );
});
