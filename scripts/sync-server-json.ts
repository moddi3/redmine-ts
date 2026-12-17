import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

// Gives packages/mcp/server.json the version that `changeset version` just wrote to
// packages/mcp/package.json, so the MCP Registry entry names the npm version it lists. Every
// `version` key in server.json, the entry's and each package's, is that version.

const mcp = resolve(import.meta.dirname, "../packages/mcp");
const pkg: unknown = JSON.parse(readFileSync(resolve(mcp, "package.json"), "utf8"));
if (!(typeof pkg === "object" && pkg !== null && "version" in pkg)) {
  throw new TypeError("packages/mcp/package.json has no version");
}
const file = resolve(mcp, "server.json");
const server: unknown = JSON.parse(readFileSync(file, "utf8"), (key, value: unknown) =>
  key === "version" ? pkg.version : value,
);
writeFileSync(file, `${JSON.stringify(server, null, 2)}\n`);
