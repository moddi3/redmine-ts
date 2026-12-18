import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import type { Access } from "@redmine-ts/sdk";
import { MAX_UPLOAD_BYTES } from "@redmine-ts/toolkit";
import type { UploadLinks } from "@redmine-ts/toolkit";
import { createRedmineMcpServer } from "../src/index.ts";

const ACCESS: ReadonlyArray<Access> = ["full", "no-delete", "read-only"];
const SELECTIONS: ReadonlyArray<string | undefined> =
  process.argv.length > 2
    ? process.argv.slice(2)
    : [undefined, "workflow", "issues,time_entries", "workflow,issues,time_entries"];

/** What an HTTP server with an https publicUrl hands its tools. The listing never calls it. */
const uploadLinks: UploadLinks = {
  maxBytes: MAX_UPLOAD_BYTES,
  create: () => Promise.reject(new Error("listing-size makes no links")),
};

const bytes = (value: unknown): number =>
  new TextEncoder().encode(JSON.stringify(value) ?? "").length;

async function listing(access: Access, selection: string | undefined) {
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
  "| Tools setting | Access | Tools | Total | Output schemas | Input schemas | Descriptions |",
  "| --- | --- | ---: | ---: | ---: | ---: | ---: |",
];
const sum = (values: ReadonlyArray<number>) => values.reduce((total, value) => total + value, 0);
for (const selection of SELECTIONS) {
  for (const access of ACCESS) {
    const tools = await listing(access, selection);
    const cells = [
      tools.length,
      bytes(tools),
      sum(tools.map((tool) => bytes(tool.outputSchema))),
      sum(tools.map((tool) => bytes(tool.inputSchema))),
      sum(tools.map((tool) => bytes(tool.description))),
    ].map((count) => count.toLocaleString("en-US"));
    rows.push(`| ${selection ?? "(every tool)"} | ${access} | ${cells.join(" | ")} |`);
  }
}
console.log(rows.join("\n"));
