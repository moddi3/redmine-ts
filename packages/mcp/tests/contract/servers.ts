import type { Access } from "@redmine-ts/sdk";
import type { Client } from "@modelcontextprotocol/client";
import { expect } from "vite-plus/test";
import { connect } from "../connect.ts";
import { adminToolCount } from "../../../toolkit/tests/tool-counts.ts";
import type { ContractServer } from "../../../toolkit/tests/contract/env.ts";

export { describeServers } from "../../../toolkit/tests/contract/env.ts";
export type { ContractServer } from "../../../toolkit/tests/contract/env.ts";

export function connectTo(
  server: ContractServer,
  access: Access = "full",
  {
    apiKey = server.adminKey,
    filesDir,
    maxResultBytes,
  }: { apiKey?: string; filesDir?: string; maxResultBytes?: number } = {},
) {
  return connect(
    { baseUrl: server.baseUrl, auth: { apiKey }, version: server.version, access },
    { filesDir, maxResultBytes },
  );
}

export async function expectAdminToolsHidden(
  server: ContractServer,
  asAdmin: Client,
  asUser: Client,
): Promise<void> {
  const everything = (await asAdmin.listTools()).tools;
  const needing = everything
    .filter((tool) => tool.description?.includes("Needs an admin key"))
    .map((tool) => tool.name);
  expect(needing).toHaveLength(adminToolCount("full", server.version));
  expect((await asUser.listTools()).tools.map((tool) => tool.name)).toEqual(
    everything.map((tool) => tool.name).filter((name) => !needing.includes(name)),
  );
  expect(asAdmin.getInstructions()).toContain('Tools whose description says "Needs an admin key"');
  expect(asUser.getInstructions()).not.toContain("admin key");
}
