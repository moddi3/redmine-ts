import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { Access } from "@redmine-ts/sdk";
import { describe, expect, test } from "vite-plus/test";
import { createRedmineTools } from "../../src/redmine-tools.ts";
import type { Tier } from "../../src/redmine-tools.ts";
import { sampleArgs } from "../sample-args.ts";
import { nonAdminToolCount, toolCount } from "../tool-counts.ts";

const ACCESS: ReadonlyArray<Access> = ["full", "no-delete", "read-only"];

const TIERS: Record<Access, ReadonlyArray<Tier>> = {
  full: ["read", "write", "delete"],
  "no-delete": ["read", "write"],
  "read-only": ["read"],
};

const REFUSED_BEFORE_SENDING: Record<Access, ReadonlyArray<string>> = {
  full: ["people_find", "attachments_upload"],
  "no-delete": ["people_find", "attachments_upload", "memberships_update"],
  "read-only": ["people_find"],
};

const refuse: typeof fetch = () => {
  throw new Error("the tools sent a request");
};

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function tools(access: Access, fetch: typeof globalThis.fetch, admin?: boolean) {
  return createRedmineTools(
    { baseUrl: "http://redmine.test", auth: { apiKey: "test-key" }, access, fetch },
    { admin },
  );
}

const src = resolve(import.meta.dirname, "../../src");

function runtimeImports(file: string, seen = new Set<string>()): Set<string> {
  const code = readFileSync(file, "utf8");
  const statements = code.matchAll(
    /^(?:import|export)\s+(?!type\s)(?:[^;]*?\sfrom\s+)?"([^"]+)";/gm,
  );
  for (const [, specifier] of statements) {
    if (specifier === undefined || seen.has(specifier)) {
      continue;
    }
    if (specifier.startsWith(".")) {
      const target = resolve(dirname(file), specifier);
      seen.add(target);
      if (target.endsWith(".ts")) {
        runtimeImports(target, seen);
      }
    } else {
      seen.add(specifier);
    }
  }
  return seen;
}

describe("createRedmineTools", () => {
  test.each(ACCESS)("lists the %s tools and instructions without a request", (access) => {
    const all = tools(access, refuse);
    const user = tools(access, refuse, false);
    expect(all.tools).toHaveLength(toolCount(access));
    expect(user.tools).toHaveLength(nonAdminToolCount(access));
    expect(all.instructions).toContain(`Access: ${access}`);
    expect(new Set(all.tools.map((tool) => tool.tier))).toEqual(new Set(TIERS[access]));
  });

  test.each(ACCESS)("calls every %s tool and gets a tool result", async (access) => {
    const sending = new Set<string>();
    let calling = "";
    const { tools: listed, call } = tools(access, async () => {
      sending.add(calling);
      return json({ errors: ["Not found"] }, 404);
    });
    for (const tool of listed) {
      calling = tool.name;
      const result = await call(tool.name, sampleArgs(tool.inputSchema));
      expect(result.content.length, tool.name).toBeGreaterThan(0);
      expect(result.isError === true || result.structuredContent !== undefined, tool.name).toBe(
        true,
      );
    }
    const names = listed.map((tool) => tool.name);
    expect(names.filter((name) => !sending.has(name))).toEqual(REFUSED_BEFORE_SENDING[access]);
  });

  test("refuses a tool that the access mode hides, as the server does", async () => {
    const { tools: listed, call } = tools("read-only", refuse);
    expect(listed.map((tool) => tool.name)).not.toContain("issues_delete");
    const result = await call("issues_delete", { issue_id: 1 });
    expect(result.isError).toBe(true);
    expect(result.content[0]).toEqual({
      type: "text",
      text: 'issues_delete sends DELETE, which the "read-only" access mode refuses. Nothing was sent.',
    });
  });

  test("throws a TypeError for a name that is not a tool", async () => {
    await expect(tools("full", refuse).call("issues_fly", {})).rejects.toThrow(
      new TypeError("Unknown tool: issues_fly"),
    );
  });

  test("loads only the JSON Schema validator of the MCP server package", () => {
    const external = [...runtimeImports(resolve(src, "redmine-tools.ts"))].filter(
      (specifier) => !specifier.startsWith(src),
    );
    expect(external.filter((specifier) => specifier.startsWith("@modelcontextprotocol/"))).toEqual([
      "@modelcontextprotocol/server/_shims",
    ]);
  });
});
