import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import pkg from "../packages/mcp/package.json" with { type: "json" };

type Listed = { registryType: string; identifier: string; version?: string };
type Entry = { version: string; packages: Array<Listed> };

function isEntry(value: unknown): value is Entry {
  return (
    typeof value === "object" &&
    value !== null &&
    "packages" in value &&
    Array.isArray(value.packages) &&
    value.packages.every((listed: unknown) => typeof listed === "object" && listed !== null)
  );
}

const file = process.argv[2] ?? resolve(import.meta.dirname, "../packages/mcp/server.json");
const server: unknown = JSON.parse(readFileSync(file, "utf8"));
if (!isEntry(server)) {
  throw new TypeError(`${file} has no packages array`);
}
server.version = pkg.version;
for (const listed of server.packages) {
  if (listed.registryType === "oci") {
    listed.identifier = listed.identifier.replace(/:[^:/]+$/, `:${pkg.version}`);
  } else {
    listed.version = pkg.version;
  }
}
writeFileSync(file, `${JSON.stringify(server, null, 2)}\n`);
