import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, test } from "vite-plus/test";
import pkg from "../../package.json" with { type: "json" };
import server from "../../server.json" with { type: "json" };

/** The stdio config that the README's install links add, with values the reader replaces. */
const stdio = {
  command: "npx",
  args: ["-y", pkg.name, "--no-delete"],
  env: { REDMINE_URL: "https://tracker.example.com", REDMINE_API_KEY: "your-key" },
};

describe("MCP Registry entry", () => {
  test("server.json names the npm package under its mcpName, at its version", () => {
    expect(server.name).toBe(pkg.mcpName);
    expect(server.version).toBe(pkg.version);
    expect(server.packages).toEqual([
      expect.objectContaining({ registryType: "npm", identifier: pkg.name, version: pkg.version }),
    ]);
  });
});

describe("README install links", () => {
  const readme = readFileSync(resolve(import.meta.dirname, "../../README.md"), "utf8");

  test("the VS Code link adds the stdio config", () => {
    const install = `vscode:mcp/install?${encodeURIComponent(JSON.stringify({ name: "redmine", type: "stdio", ...stdio }))}`;
    expect(readme).toContain(`(https://vscode.dev/redirect?url=${encodeURIComponent(install)})`);
  });

  test("the Grok Build link adds the stdio config", () => {
    const config = encodeURIComponent(btoa(JSON.stringify(stdio)));
    expect(readme).toContain(`(https://cursor.com/install-mcp?name=redmine&config=${config})`);
  });
});
