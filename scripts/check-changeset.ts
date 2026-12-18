import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");

export function needingChangeset(
  changed: Array<string>,
  added: Array<string>,
  published: Set<string>,
): Array<string> {
  if (added.some((path) => /^\.changeset\/(?!README\.md$)[^/]+\.md$/.test(path))) {
    return [];
  }
  return changed.filter((path) => {
    const name = /^packages\/([^/]+)\/src\//.exec(path)?.[1];
    return name !== undefined && published.has(name);
  });
}

function publishedPackages(): Set<string> {
  const names = readdirSync(join(root, "packages"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((name) => {
      const manifest: unknown = JSON.parse(
        readFileSync(join(root, "packages", name, "package.json"), "utf8"),
      );
      return !(manifest instanceof Object && "private" in manifest && manifest.private === true);
    });
  return new Set(names);
}

function diff(base: string, ...args: Array<string>): Array<string> {
  return execFileSync("git", ["diff", "--name-only", "-z", ...args, `${base}...HEAD`], {
    cwd: root,
    encoding: "utf8",
  })
    .split("\0")
    .filter(Boolean);
}

if (process.argv[1] === import.meta.filename) {
  const base = process.argv[2] ?? "origin/main";
  // Without --no-renames, a file moved out of src lists only its new path.
  const files = needingChangeset(
    diff(base, "--no-renames"),
    diff(base, "--diff-filter=A"),
    publishedPackages(),
  );
  if (files.length > 0) {
    console.error(
      `These files change a published package since ${base}, and no changeset comes with them:`,
    );
    for (const file of files) {
      console.error(`  ${file}`);
    }
    console.error(
      "Run `vp run changeset` to add one, or label the pull request `no-release` when the change needs no release.",
    );
    process.exit(1);
  }
  console.log(`No changeset is missing since ${base}.`);
}
