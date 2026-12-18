import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import type { Access } from "@redmine-ts/sdk";
import { MAX_UPLOAD_BYTES } from "@redmine-ts/toolkit";
import type { Plugin, UploadLinks } from "@redmine-ts/toolkit";
import { createRedmineMcpServer } from "../src/index.ts";

const ACCESS: ReadonlyArray<Access> = ["full", "no-delete", "read-only"];
const SELECTIONS: ReadonlyArray<string | undefined> =
  process.argv.length > 2
    ? process.argv.slice(2)
    : [undefined, "workflow", "issues,time_entries", "workflow,issues,time_entries"];
const WITH_CHECKLISTS: ReadonlyArray<string | undefined> =
  process.argv.length > 2 ? [] : [undefined, "workflow,checklists"];

const uploadLinks: UploadLinks = {
  maxBytes: MAX_UPLOAD_BYTES,
  create: () => Promise.reject(new Error("listing-size makes no links")),
};

const bytes = (value: unknown): number =>
  new TextEncoder().encode(JSON.stringify(value) ?? "").length;

async function listing(access: Access, selection: string | undefined, plugins: Array<Plugin>) {
  const server = createRedmineMcpServer(
    {
      baseUrl: "http://redmine.invalid",
      auth: { apiKey: "listing-size" },
      version: "7.0",
      access,
      fetch: async () => new Response("{}", { status: 404 }),
    },
    {
      admin: true,
      uploadLinks,
      plugins,
      ...(selection === undefined ? {} : { tools: selection.split(",") }),
    },
  );
  const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
  await server.connect(serverEnd);
  const client = new Client({ name: "listing-size", version: "0.0.0" });
  await client.connect(clientEnd);
  const { tools } = await client.listTools();
  await client.close();
  return tools;
}

const rows = [
  "| Tools setting | Plugins | Access | Tools | Total | Output schemas | Input schemas | Descriptions |",
  "| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |",
];
const sum = (values: ReadonlyArray<number>) => values.reduce((total, value) => total + value, 0);
const CHECKLISTS: Array<Plugin> = ["checklists"];
const runs = [
  ...SELECTIONS.map((selection) => ({ selection, plugins: [] })),
  ...WITH_CHECKLISTS.map((selection) => ({ selection, plugins: CHECKLISTS })),
];
for (const { selection, plugins } of runs) {
  for (const access of ACCESS) {
    const tools = await listing(access, selection, plugins);
    const cells = [
      tools.length,
      bytes(tools),
      sum(tools.map((tool) => bytes(tool.outputSchema))),
      sum(tools.map((tool) => bytes(tool.inputSchema))),
      sum(tools.map((tool) => bytes(tool.description))),
    ].map((count) => count.toLocaleString("en-US"));
    const setting = selection === undefined ? "(every tool)" : `\`${selection}\``;
    const plugin = plugins.length === 0 ? "(none)" : `\`${plugins.join(",")}\``;
    rows.push(`| ${setting} | ${plugin} | ${access} | ${cells.join(" | ")} |`);
  }
}
console.log(rows.join("\n"));
