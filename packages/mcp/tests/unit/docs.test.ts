import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Access, RedmineVersion } from "@redmine-ts/sdk";
import { PLUGINS, TOOL_GROUPS } from "@redmine-ts/toolkit";
import { describe, expect, test } from "vite-plus/test";
import { connect } from "../connect.ts";

const mcp = resolve(import.meta.dirname, "../..");
const repo = resolve(mcp, "../..");
const examples = readdirSync(resolve(mcp, "examples"), { recursive: true, encoding: "utf8" })
  .filter((name) => name.endsWith(".ts"))
  .map((name) => readFileSync(resolve(mcp, "examples", name), "utf8"));

const pages = [
  "packages/mcp/README.md",
  ...readdirSync(resolve(repo, "docs/mcp"))
    .filter((name) => name.endsWith(".md"))
    .map((name) => `docs/mcp/${name}`),
];
const embedding = "docs/mcp/embedding.md";

const tsBlocks = (page: string) =>
  [...readFileSync(resolve(repo, page), "utf8").matchAll(/^```ts\n([\s\S]*?)^```$/gm)].map(
    ([, code]) => code!,
  );

describe("MCP documentation", () => {
  test("reads typechecked examples, including the Bun and Workers ones", () => {
    expect(examples.length).toBeGreaterThanOrEqual(5);
  });

  test(`finds the code of ${embedding}`, () => {
    expect(pages).toContain(embedding);
    expect(tsBlocks(embedding).length).toBeGreaterThan(0);
  });

  test.each(pages)(
    "every ts block in %s is a verbatim excerpt of a typechecked example",
    (page) => {
      const drifted = tsBlocks(page).filter(
        (code) => !examples.some((example) => example.includes(code)),
      );
      expect(drifted).toEqual([]);
    },
  );

  test("states the tool counts the server lists", async () => {
    const count = async (access: Access, version?: RedmineVersion) => {
      const client = await connect({
        baseUrl: "http://redmine.test",
        auth: { apiKey: "test-key" },
        fetch: async () => new Response("{}", { status: 404 }),
        access,
        ...(version === undefined ? {} : { version }),
      });
      return (await client.listTools()).tools.length;
    };
    const read = (page: string) => readFileSync(resolve(repo, page), "utf8");
    const [full, full61, noDelete, readOnly] = [
      await count("full"),
      await count("full", "6.1"),
      await count("no-delete"),
      await count("read-only"),
    ];
    const generated = [...TOOL_GROUPS]
      .filter(([group]) => group !== "workflow" && !PLUGINS.some((plugin) => plugin === group))
      .flatMap(([, tools]) => tools).length;
    const stated: Array<[page: string, text: string]> = [
      ["packages/mcp/README.md", `a tool for each of the ${generated} SDK operations`],
      ["packages/mcp/README.md", `${generated} tools come from`],
      ["docs/mcp/tools.md", `All ${full} tools.`],
      ["docs/mcp/tools.md", `${noDelete} tools. The \`DELETE\` tools are gone.`],
      ["docs/mcp/tools.md", `${readOnly} tools, the reads`],
      ["docs/mcp/tools.md", `a 6.1 server lists ${full61} tools`],
      ["docs/compatibility.md", `| Every operation                          | ${full} tools in`],
      ["docs/compatibility.md", `| ${full61} tools in \`full\` mode`],
    ];
    for (const [page, text] of stated) {
      expect(read(page), page).toContain(text);
    }
  });

  test("lists every tool group with its tools in tools.md", () => {
    const page = readFileSync(resolve(repo, "docs/mcp/tools.md"), "utf8");
    const section = page.split("### Choose tools by group")[1]!.split("\n### ")[0]!;
    const rows = [...section.matchAll(/^\| `(\w+)` +\| (.+?) +\|$/gm)].map(([, group, tools]) => [
      group,
      tools!.split(", ").map((tool) => tool.replaceAll("`", "")),
    ]);
    expect(rows).toEqual([...TOOL_GROUPS].map(([group, tools]) => [group, tools]));
  });
});
