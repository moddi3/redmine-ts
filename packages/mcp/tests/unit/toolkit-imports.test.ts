import { readdirSync, readFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { expect, test } from "vite-plus/test";

const tests = resolve(import.meta.dirname, "..");
const toolkitDir = resolve(import.meta.dirname, "../../../toolkit");
const toolkitSrc = resolve(toolkitDir, "src");

test("no test of the server names a file of the toolkit's source", () => {
  const naming = readdirSync(tests, { recursive: true, encoding: "utf8" }).filter(
    (file) =>
      file.endsWith(".ts") &&
      file !== "unit/http.test.ts" &&
      readFileSync(resolve(tests, file), "utf8").includes(
        `${basename(toolkitDir)}/${basename(toolkitSrc)}/`,
      ),
  );
  expect(naming).toEqual([]);
});
