import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const RE_EXPORT_PATTERN = /^export\s+(?:type\s+)?(?:\*|\{[^}]*\})\s*from\s*["'](\.[^"']+)["']/gmu;

const cache = new Map<string, ReadonlySet<string>>();

/** The entry files and every file they re-export from, as absolute paths. */
export function publicApiFiles(cwd: string, entries: ReadonlyArray<string>): ReadonlySet<string> {
  const key = `${cwd}\0${entries.join("\0")}`;
  const cached = cache.get(key);
  if (cached) {
    return cached;
  }
  const files = new Set<string>();
  const pending = entries.map((entry) => resolve(cwd, entry));
  for (let file = pending.pop(); file !== undefined; file = pending.pop()) {
    if (files.has(file)) {
      continue;
    }
    files.add(file);
    for (const match of readFileSync(file, "utf8").matchAll(RE_EXPORT_PATTERN)) {
      pending.push(resolve(dirname(file), match[1] ?? ""));
    }
  }
  cache.set(key, files);
  return files;
}
