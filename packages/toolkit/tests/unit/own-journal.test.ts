import { createRedmine } from "@redmine-ts/sdk";
import { describe, expect, test } from "vite-plus/test";
import { z } from "zod";
import { revealKeys } from "../../src/api-keys.ts";
import { catalogTools } from "../../src/catalog-tools.ts";
import { resultBudget } from "../../src/result-budget.ts";
import type { ToolContext, ToolSpec } from "../../src/tools.ts";
import { textEditTool } from "../../src/workflow/text-edit.ts";
import { wholeText } from "../../src/text-range.ts";
import { createLookups } from "../../src/workflows.ts";

const IssuePut = z.object({
  issue: z.object({ description: z.string().optional(), notes: z.string().optional() }),
});

const json = (body: unknown): Response =>
  new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });

function fakeRedmine() {
  const state = {
    description: "one",
    journals: [] as Array<{
      id: number;
      user: { id: number; name: string };
      notes: string;
      created_on: string;
      details: Array<{
        property: string;
        name: string;
        old_value: string | null;
        new_value: string | null;
      }>;
    }>,
  };
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const { pathname } = new URL(request.url);
    if (request.method === "GET" && pathname === "/issues/7.json") {
      return json({
        issue: {
          id: 7,
          subject: "Edit me",
          description: state.description,
          journals: state.journals,
        },
      });
    }
    if (request.method === "PUT" && pathname === "/issues/7.json") {
      const { issue } = IssuePut.parse(await request.json());
      state.journals.push({
        id: state.journals.length + 1,
        user: { id: 1, name: "Redmine Admin" },
        notes: issue.notes ?? "",
        created_on: "2026-12-18T10:00:00Z",
        details:
          issue.description === undefined
            ? []
            : [
                {
                  property: "attr",
                  name: "description",
                  old_value: state.description,
                  new_value: issue.description,
                },
              ],
      });
      state.description = issue.description ?? state.description;
      return new Response(null, { status: 204 });
    }
    return new Response(null, { status: 404 });
  };
  return createRedmine({ baseUrl: "http://redmine.test", auth: { apiKey: "k" }, fetch });
}

/** A context whose lookup of the key's user fails with an error that is not a RedmineError. */
function failingContext(rm: ReturnType<typeof fakeRedmine>): ToolContext {
  return {
    access: "full",
    lookups: {
      ...createLookups(rm)(),
      currentUser: () => Promise.reject(new TypeError("cannot read the user")),
    },
    redact: revealKeys,
    credentials: [],
    unhidden: rm,
    files: undefined,
    uploadLinks: undefined,
    budget: resultBudget(32_000),
  };
}

function catalogTool(name: string): ToolSpec {
  const tool = catalogTools.find((candidate) => candidate.name === name);
  if (tool === undefined) {
    throw new Error(`no tool ${name}`);
  }
  return tool;
}

describe("a write whose journal cannot be read back", () => {
  test("issues_update returns without journal and does not fail the saved notes", async () => {
    const rm = fakeRedmine();
    const { structured } = await catalogTool("issues_update").run(
      rm,
      { issue_id: 7, notes: "Looked into it" },
      failingContext(rm),
    );
    expect(structured).toEqual({ ok: true });
  });

  test("text_edit returns without journal and does not fail the saved description", async () => {
    const rm = fakeRedmine();
    const { structured } = await textEditTool.run(
      rm,
      {
        uri: "redmine://issues/7/description",
        hash: (await wholeText("one", "redmine://issues/7/description")).hash,
        edits: [{ old: "one", new: "two" }],
      },
      failingContext(rm),
    );
    expect(structured).toMatchObject({ uri: "redmine://issues/7/description", total_length: 3 });
    expect(structured).not.toHaveProperty("journal");
  });
});
