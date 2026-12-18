import { readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, expect, test } from "vite-plus/test";
import pkg from "../../package.json" with { type: "json" };
import { specifiers } from "../specifiers.ts";

const root = resolve(import.meta.dirname, "../..");

const source = (built: string): string =>
  resolve(root, built.replace(/^\.\/dist\//, "src/").replace(/\.mjs$/, ".ts"));

const VALIDATORS = Object.values(pkg.imports["#validator"]).map(source);

function imports(file: string, seen: Map<string, string>): void {
  for (const specifier of specifiers(file)) {
    const targets = specifier.startsWith(".")
      ? [resolve(dirname(file), specifier)]
      : specifier === "#validator"
        ? VALIDATORS
        : [];
    if (targets.length === 0) {
      seen.set(specifier, file);
    }
    for (const target of targets.filter((path) => !seen.has(path))) {
      seen.set(target, file);
      imports(target, seen);
    }
  }
}

const ENTRIES = Object.entries(pkg.exports).filter(([name]) => name !== "./package.json");

describe.each(ENTRIES)("the entry %s", (_name, built) => {
  test("imports nothing from @modelcontextprotocol/*, at runtime or in its types", () => {
    const seen = new Map<string, string>();
    imports(source(built), seen);
    const mcp = [...seen].filter(([specifier]) => specifier.startsWith("@modelcontextprotocol/"));
    expect(mcp.map(([specifier, file]) => `${specifier} from ${file}`)).toEqual([]);
    expect(seen.size).toBeGreaterThan(0);
  });
});

test.each(["./node", "./workflows"] as const)("the entry %s reaches no zod", (entry) => {
  const seen = new Map<string, string>();
  imports(source(pkg.exports[entry]), seen);
  expect([...seen.keys()].filter((specifier) => specifier === "zod")).toEqual([]);
  expect(seen.size).toBeGreaterThan(0);
});

test("no file in src/workflows reaches zod, so the /workflows entry can take any of them", () => {
  const dir = resolve(root, "src/workflows");
  const files = readdirSync(dir).map((file) => resolve(dir, file));
  const reaching = files.flatMap((file) => {
    const seen = new Map<string, string>();
    imports(file, seen);
    return seen.has("zod") ? [`zod from ${seen.get("zod")}`] : [];
  });
  expect(reaching).toEqual([]);
  expect(files.length).toBeGreaterThan(5);
});

test("no file of the package, in src or tests, imports from @modelcontextprotocol/*", () => {
  const files = ["src", "tests"].flatMap((dir) =>
    readdirSync(resolve(root, dir), { recursive: true, encoding: "utf8" })
      .filter((file) => /\.[cm]?[jt]s$/.test(file))
      .map((file) => resolve(root, dir, file)),
  );
  const reaching = files.flatMap((file) =>
    specifiers(file)
      .filter((specifier) => specifier.startsWith("@modelcontextprotocol/"))
      .map((specifier) => `${specifier} from ${file}`),
  );
  expect(reaching).toEqual([]);
  expect(files.length).toBeGreaterThan(40);
});
