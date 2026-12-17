import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import pkg from "../packages/mcp/package.json" with { type: "json" };

// Gives packages/mcp/server.json the version that `changeset version` just wrote to
// packages/mcp/package.json, so the MCP Registry entry names the npm version it lists. Every
// `version` key in server.json, the entry's and each package's, is that version.

const file = resolve(import.meta.dirname, "../packages/mcp/server.json");
const server: unknown = JSON.parse(readFileSync(file, "utf8"), (key, value: unknown) =>
  key === "version" ? pkg.version : value,
);
writeFileSync(file, `${JSON.stringify(server, null, 2)}\n`);
