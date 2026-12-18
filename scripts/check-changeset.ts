// `node scripts/check-changeset.ts [base]` fails when the commits since `base` (origin/main by default)
// change the src/ of a published package and add no changeset under .changeset/. CI runs it on every
// pull request, against the base branch.

import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");

/** The src/ files that need a changeset, or none when `added` holds one or no published package changed. */
export function needingChangeset(
  changed: Array<string>,
  added: Array<string>,
  published: Set<string>,
): Array<string> {
  if (
    added.some((path) => /^\.changeset\/[^/]+\.md$/.test(path) && path !== ".changeset/README.md")
  ) {
    return [];
  }
  return changed.filter((path) => {
    const match = /^packages\/([^/]+)\/src\//.exec(path);
    return match !== null && published.has(match[1]);
  });
}

function publishedPackages(): Set<string> {
  const dirs = readdirSync(join(root, "packages"), { withFileTypes: true }).filter((entry) =>
    entry.isDirectory(),
  );
  return new Set(
    dirs
      .filter((dir) => {
        const manifest: unknown = JSON.parse(
          readFileSync(join(root, "packages", dir.name, "package.json"), "utf8"),
        );
        return !(
          typeof manifest === "object" &&
          manifest !== null &&
          "private" in manifest &&
          manifest.private === true
        );
      })
      .map((dir) => dir.name),
  );
}

function diff(base: string, ...args: Array<string>): Array<string> {
  return execFileSync("git", ["diff", "--name-only", ...args, `${base}...HEAD`], {
    cwd: root,
    encoding: "utf8",
  })
    .split("\n")
    .filter(Boolean);
}

if (process.argv[1] === import.meta.filename) {
  const base = process.argv[2] ?? "origin/main";
  const files = needingChangeset(diff(base), diff(base, "--diff-filter=A"), publishedPackages());
  if (files.length > 0) {
    console.error(
      `These files change a published package since ${base}, and no changeset comes with them:`,
    );
    for (const file of files) {
      console.error(`  ${file}`);
    }
    console.error(
      "Run `vp run changeset` to add one, or `vp run changeset --empty` when the change needs no release.",
    );
    process.exit(1);
  }
  console.log(`No changeset is missing since ${base}.`);
}
