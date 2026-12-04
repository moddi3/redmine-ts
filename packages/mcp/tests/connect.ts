import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import type { RedmineConfig } from "@redmine-ts/sdk";
import { createRedmineMcpServer } from "../src/index.ts";
import { localFiles } from "../src/node.ts";

export interface ServerSettings {
  filesDir?: string;
  dangerouslyRevealApiKeys?: boolean;
  maxResultBytes?: number;
  admin?: boolean;
}

export async function connect(
  config: RedmineConfig,
  { filesDir, dangerouslyRevealApiKeys, maxResultBytes, admin }: ServerSettings = {},
): Promise<Client> {
  const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
  const files = filesDir === undefined ? undefined : localFiles(filesDir);
  const server = createRedmineMcpServer(config, {
    files,
    dangerouslyRevealApiKeys,
    maxResultBytes,
    admin,
  });
  await server.connect(serverEnd);
  const client = new Client({ name: "redmine-mcp-tests", version: "0.0.0" });
  await client.connect(clientEnd);
  return client;
}

export type Json = string | number | boolean | null | Array<Json> | { [key: string]: Json };

export function lastJson(result: { content?: unknown }): Json {
  const blocks = (result.content ?? []) as Array<{ type: string; text?: string }>;
  const last = blocks.at(-1);
  if (last?.type !== "text" || last.text === undefined) {
    throw new Error("no text block");
  }
  return JSON.parse(last.text);
}

export function texts(result: { content?: unknown }): Array<string> {
  return ((result.content ?? []) as Array<{ type: string; text?: string }>).map(
    (b) => b.text ?? "",
  );
}
