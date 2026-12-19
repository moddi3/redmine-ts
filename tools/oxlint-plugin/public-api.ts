import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const RE_EXPORT_PATTERN = /^export\s+(?:type\s+)?(?:\*|\{[^}]*\})\s*from\s*["'](\.[^"']+)["']/gmu;

const REPOSITORY_ROOT = resolve(import.meta.dirname, "../..");

const cache = new Map<string, ReadonlySet<string>>();

export function publicApiFiles(entries: ReadonlyArray<string>): ReadonlySet<string> {
  const key = entries.join("\0");
  const cached = cache.get(key);
  if (cached) {
    return cached;
  }
  const files = new Set<string>();
  const pending = entries.map((entry) => resolve(REPOSITORY_ROOT, entry));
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
