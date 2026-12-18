import { readdirSync, readFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { expect, test } from "vite-plus/test";
import toolkit from "../../../toolkit/package.json" with { type: "json" };
import { specifiers } from "../../../toolkit/tests/specifiers.ts";
import pkg from "../../package.json" with { type: "json" };

const src = resolve(import.meta.dirname, "../../src");
const tests = resolve(import.meta.dirname, "..");
const toolkitDir = resolve(import.meta.dirname, "../../../toolkit");
const mcpDir = resolve(import.meta.dirname, "../..");
const toolkitSrc = resolve(toolkitDir, "src");

const manifest: { readonly name: string; readonly imports?: object } = pkg;
const IMPORTS: ReadonlySet<string> = new Set(Object.keys(manifest.imports ?? {}));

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
    (specifier.startsWith(toolkit.name) && !ENTRIES.has(specifier)) ||
    (specifier.startsWith("#") && !IMPORTS.has(specifier));
  const reaching = files.flatMap((file) =>
    specifiers(resolve(src, file)).flatMap((specifier) =>
      reaches(file, specifier) ? [`${file}: ${specifier}`] : [],
    ),
  );
  expect(reaching).toEqual([]);
  expect(files.length).toBeGreaterThan(10);
});

test("no test of the server imports the toolkit's source", () => {
  const files = readdirSync(tests, { recursive: true, encoding: "utf8" }).filter((file) =>
    file.endsWith(".ts"),
  );
  const reaching = files.flatMap((file) =>
    specifiers(resolve(tests, file)).flatMap((specifier) =>
      specifier.startsWith(".") &&
      resolve(tests, file, "..", specifier).startsWith(`${toolkitSrc}/`)
        ? [`${file}: ${specifier}`]
        : [],
    ),
  );
  expect(reaching).toEqual([]);
  expect(files.length).toBeGreaterThan(10);
});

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

test("no file of the toolkit imports from the server", () => {
  const files = readdirSync(toolkitDir, { recursive: true, encoding: "utf8" }).filter(
    (file) => /\.[cm]?[jt]s$/.test(file) && !/(^|\/)(node_modules|dist)\//.test(file),
  );
  const reaches = (file: string, specifier: string): boolean =>
    (specifier.startsWith(".") &&
      resolve(toolkitDir, file, "..", specifier).startsWith(`${mcpDir}/`)) ||
    specifier === "@redmine-ts/mcp" ||
    specifier.startsWith("@redmine-ts/mcp/");
  const reaching = files.flatMap((file) =>
    specifiers(resolve(toolkitDir, file)).flatMap((specifier) =>
      reaches(file, specifier) ? [`${file}: ${specifier}`] : [],
    ),
  );
  expect(reaching).toEqual([]);
  expect(files.filter((file) => file.startsWith("tests/")).length).toBeGreaterThan(10);
});
