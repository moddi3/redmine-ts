import { readFileSync, writeFileSync } from "node:fs";
import type { Access } from "@redmine-ts/sdk";
import { describe, expect, it } from "vite-plus/test";
import pkg from "../../package.json" with { type: "json" };
import { connect } from "../connect.ts";

const ACCESS: ReadonlyArray<Access> = ["full", "no-delete", "read-only"];

const UPDATE = process.env.UPDATE_LISTING === "1";

const at = (file: string): URL => new URL(`../listing/${file}`, import.meta.url);

type Tool = Awaited<ReturnType<Awaited<ReturnType<typeof connect>>["listTools"]>>["tools"][number];

interface Listing {
  initialize: unknown;
  resourceTemplates: unknown;
  tools: Array<string | Tool>;
}

async function answers(access: Access): Promise<{ listing: Listing; tools: Array<Tool> }> {
  const client = await connect({
    baseUrl: "http://redmine.test",
    auth: { apiKey: "test-key" },
    access,
    fetch: () => Promise.reject(new Error("listing sends no request")),
  });
  const server = client.getServerVersion();
  expect(server?.version, "serverInfo.version").toBe(pkg.version);
  const initialize = {
    protocolVersion: client.getNegotiatedProtocolVersion(),
    serverInfo: { ...server, version: "<package.json version>" },
    capabilities: client.getServerCapabilities(),
    instructions: client.getInstructions(),
  };
  const { tools } = await client.listTools();
  const { resourceTemplates } = await client.listResourceTemplates();
  await client.close();
  return {
    listing: {
      initialize,
      resourceTemplates,
      tools: tools.map((tool) => tool.name),
    },
    tools,
  };
}

function readTools(): Map<string, Tool> {
  const lines = readFileSync(at("tools.jsonl"), "utf8").trimEnd().split("\n");
  return new Map(
    lines.map((line) => {
      const tool: Tool = JSON.parse(line);
      return [tool.name, tool];
    }),
  );
}

describe.runIf(UPDATE)("update the listing", () => {
  it("writes every answer", async () => {
    const full = await answers("full");
    const shared = new Map(full.tools.map((tool) => [tool.name, JSON.stringify(tool)]));
    writeFileSync(at("tools.jsonl"), [...shared.values()].map((line) => `${line}\n`).join(""));
    for (const access of ACCESS) {
      const { listing, tools } = access === "full" ? full : await answers(access);
      const own = tools.map((tool) =>
        shared.get(tool.name) === JSON.stringify(tool) ? tool.name : tool,
      );
      writeFileSync(
        at(`${access}.json`),
        `${JSON.stringify({ ...listing, tools: own }, null, 2)}\n`,
      );
    }
  });
});

describe.skipIf(UPDATE)("the server's answers", () => {
  it.each(ACCESS)("stay the same for %s access", async (access) => {
    const shared = readTools();
    const expected: Listing = JSON.parse(readFileSync(at(`${access}.json`), "utf8"));
    const { listing, tools } = await answers(access);
    expect(listing.initialize, "initialize").toEqual(expected.initialize);
    expect(listing.resourceTemplates, "resources/templates/list").toEqual(
      expected.resourceTemplates,
    );
    const wanted = expected.tools.map((tool) =>
      typeof tool === "string" ? (shared.get(tool) ?? tool) : tool,
    );
    expect(listing.tools, "tool names in tools/list").toEqual(
      wanted.map((tool) => (typeof tool === "string" ? tool : tool.name)),
    );
    for (const [index, tool] of tools.entries()) {
      expect(tool, `tools/list entry ${tool.name}`).toEqual(wanted[index]);
    }
    expect(JSON.stringify(tools), "tools/list, byte for byte").toBe(JSON.stringify(wanted));
    expect(JSON.stringify(listing.initialize), "initialize, byte for byte").toBe(
      JSON.stringify(expected.initialize),
    );
  });
});
