import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, expect, test } from "vite-plus/test";
import pkg from "../../package.json" with { type: "json" };

const root = resolve(import.meta.dirname, "../..");

const source = (built: string): string =>
  resolve(root, built.replace(/^\.\/dist\//, "src/").replace(/\.mjs$/, ".ts"));

const VALIDATORS = Object.values(pkg.imports["#validator"]).map(source);

function imports(file: string, seen: Map<string, string>): void {
  const code = readFileSync(file, "utf8");
  for (const [, specifier] of code.matchAll(/^(?:import|export)\s[^;]*?\sfrom\s+"([^"]+)";/gm)) {
    if (specifier === undefined) {
      continue;
    }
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
