import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, onTestFinished, test } from "vite-plus/test";
import pkg from "../../package.json" with { type: "json" };
import server from "../../server.json" with { type: "json" };
import { TEXT_FORMATTINGS } from "@redmine-ts/toolkit";
import { LEAST_TO_MOST_STRICT } from "../../src/access.ts";

const stdio = {
  command: "npx",
  args: ["-y", pkg.name, "--no-delete"],
  env: { REDMINE_URL: "https://tracker.example.com", REDMINE_API_KEY: "your-key" },
};

describe("MCP Registry entry", () => {
  test("server.json names the npm package and the image under its mcpName, at its version", () => {
    expect(server.name).toBe(pkg.mcpName);
    expect(server.version).toBe(pkg.version);
    expect(server.packages).toEqual([
      expect.objectContaining({ registryType: "npm", identifier: pkg.name, version: pkg.version }),
      expect.objectContaining({
        registryType: "oci",
        identifier: `ghcr.io/moddi3/redmine-ts:${pkg.version}`,
      }),
    ]);
    expect(server.packages[1]).not.toHaveProperty("version");
  });

  test("the choices of each setting are the values the server accepts", () => {
    for (const listed of server.packages) {
      const choices = Object.fromEntries(
        listed.environmentVariables.flatMap((variable) =>
          "choices" in variable ? [[variable.name, variable.choices]] : [],
        ),
      );
      expect(choices).toEqual({
        REDMINE_MCP_ACCESS: LEAST_TO_MOST_STRICT,
        REDMINE_MCP_TEXT_FORMATTING: TEXT_FORMATTINGS,
      });
    }
  });

  test("the image carries the label the registry checks and the entrypoint the entry names", () => {
    const dockerfile = readFileSync(resolve(import.meta.dirname, "../../Dockerfile"), "utf8");
    expect(dockerfile).toContain(`io.modelcontextprotocol.server.name="${server.name}"`);
    const entrypoint = server.packages.flatMap((listed) =>
      (listed.runtimeArguments ?? [])
        .filter((argument) => argument.name === "--entrypoint")
        .map((argument) => argument.value),
    );
    expect(entrypoint).toHaveLength(1);
    expect(dockerfile).toContain(`ENTRYPOINT ["${entrypoint[0]}"]`);
  });

  test("the sync script sets the entry version, the npm version, and the image tag, and no other version key", () => {
    const dir = mkdtempSync(join(tmpdir(), "server-json-"));
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
    const file = join(dir, "server.json");
    const stale = {
      ...server,
      version: "0.0.1",
      packages: server.packages.map((listed) =>
        listed.registryType === "oci"
          ? { ...listed, identifier: "ghcr.io/moddi3/redmine-ts:0.0.1" }
          : { ...listed, version: "0.0.1" },
      ),
      _meta: { tool: { version: "9.9.9" } },
    };
    writeFileSync(file, JSON.stringify(stale));
    execFileSync(process.execPath, [
      resolve(import.meta.dirname, "../../../../scripts/sync-server-json.ts"),
      file,
    ]);
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({
      ...stale,
      version: pkg.version,
      packages: server.packages,
    });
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
