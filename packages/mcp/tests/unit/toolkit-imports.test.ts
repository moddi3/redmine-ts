import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "vite-plus/test";
import toolkit from "../../../toolkit/package.json" with { type: "json" };

const src = resolve(import.meta.dirname, "../../src");

const ENTRIES = new Set(
  Object.keys(toolkit.exports)
    .filter((entry) => entry !== "./package.json")
    .map((entry) => entry.replace(/^\./, toolkit.name)),
);

test("the server reaches the toolkit only through its published entries", () => {
  const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((file) =>
    file.endsWith(".ts"),
  );
  const reaches = (file: string, specifier: string): boolean =>
    (specifier.startsWith(".") && resolve(src, file, "..", specifier).includes("/toolkit/")) ||
    (specifier.startsWith(toolkit.name) && !ENTRIES.has(specifier));
  const reaching = files.flatMap((file) =>
    [...readFileSync(resolve(src, file), "utf8").matchAll(/from "([^"]+)"/g)].flatMap(
      ([, specifier = ""]) => (reaches(file, specifier) ? [`${file}: ${specifier}`] : []),
    ),
  );
  expect(reaching).toEqual([]);
  expect(files.length).toBeGreaterThan(10);
});
