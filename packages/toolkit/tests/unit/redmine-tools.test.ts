import type { Access } from "@redmine-ts/sdk";
import { describe, expect, test } from "vite-plus/test";
import { createRedmineTools, UnknownToolError } from "../../src/index.ts";
import { INSTRUCTIONS_KEPT_BY_EVERY_CLIENT } from "../../src/tool-layer.ts";
import { TOOL_GROUPS, TOOL_NAMES } from "../../src/tool-groups.ts";
import type { Tier } from "../../src/index.ts";
import { asInput } from "../input.ts";
import { sampleArgs } from "../sample-args.ts";
import { nonAdminToolCount, toolCount } from "../tool-counts.ts";

const ACCESS: ReadonlyArray<Access> = ["full", "no-delete", "read-only"];

const TIERS: Record<Access, ReadonlyArray<Tier>> = {
  full: ["read", "write", "delete"],
  "no-delete": ["read", "write"],
  "read-only": ["read"],
};

const REFUSED_BEFORE_SENDING: Record<Access, ReadonlyArray<string>> = {
  full: ["text_read", "text_edit", "people_find", "attachments_upload", "files_create"],
  "no-delete": [
    "text_read",
    "text_edit",
    "people_find",
    "attachments_upload",
    "memberships_update",
    "files_create",
  ],
  "read-only": ["text_read", "people_find"],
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

/** The names of the tools a selection lists, one per line. */
function listed(tools: ReadonlyArray<string>, access: Access, version: "6.1" | "7.0" | undefined) {
  return createRedmineTools(
    { baseUrl: "http://redmine.test", auth: { apiKey: "k" }, access, version, fetch: refuse },
    { tools },
  )
    .tools.map((tool) => tool.name)
    .join("\n");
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

  test.each(ACCESS)(
    "gives each listed attachment tool a sentence that reads alone, in %s access",
    (access) => {
      const sentences = {
        attachments_upload: "attachments_upload carries a file to Redmine.",
        attachments_download: "attachments_download carries a file from Redmine.",
      };
      for (const selection of [undefined, ["attachments_upload"], ["attachments_download"]]) {
        const redmine = createRedmineTools(
          { baseUrl: "http://redmine.test", auth: { apiKey: "test-key" }, access, fetch: refuse },
          { tools: selection },
        );
        const names = new Set(redmine.tools.map((tool) => tool.name));
        for (const [name, sentence] of Object.entries(sentences)) {
          expect(redmine.instructions.includes(sentence), `${name} in ${selection}`).toBe(
            names.has(name),
          );
        }
      }
    },
  );

  test("ends the ids line within the first 512 characters, and names issues_apply_update only after it, for every access mode, version line, group alone, workflow with each group, and every tool", () => {
    const groups = [...TOOL_GROUPS.keys()];
    const selections = [
      ...groups.map((group) => [group]),
      ...groups.flatMap((group) => (group === "workflow" ? [] : [["workflow", group]])),
      [...TOOL_NAMES],
    ];
    const apply = "issues_apply_update writes an issue update by names.";
    const withoutApply = (text: string) =>
      text
        .split("\n")
        .flatMap((line) => {
          const kept = line.split(/(?<=\.) /).filter((one) => one !== apply);
          return line !== "" && kept.length === 0 ? [] : [kept.join(" ")];
        })
        .join("\n");
    let checked = 0;
    for (const access of ACCESS) {
      for (const version of [undefined, "6.1", "7.0"] as const) {
        for (const tools of selections) {
          const label = `${access} ${version ?? "-"} ${tools.length > 2 ? "all" : tools.join("+")}`;
          let instructions: string;
          try {
            ({ instructions } = createRedmineTools(
              {
                baseUrl: "http://redmine.test",
                auth: { apiKey: "k" },
                access,
                version,
                fetch: refuse,
              },
              { tools },
            ));
          } catch {
            // The selection lists no tool in this mode, so there are no instructions.
            continue;
          }
          const lines = instructions.split("\n");
          const ids = lines.find((line) => /\bids\b/.test(line))!;
          for (const name of ["reference_data", "issues_propose_update"]) {
            expect(ids.includes(name), label).toBe(
              new RegExp(`^${name}\\b`, "m").test(listed(tools, access, version)),
            );
          }
          const idsEnd = instructions.indexOf(ids) + ids.length;
          expect(idsEnd, label).toBeLessThanOrEqual(INSTRUCTIONS_KEPT_BY_EVERY_CLIENT);
          const at = instructions.indexOf(apply);
          expect(at >= 0, label).toBe(
            access !== "read-only" &&
              (tools.includes("workflow") || tools.includes("issues_apply_update")),
          );
          if (at >= 0) {
            expect(at, label).toBeGreaterThan(idsEnd);
            if (tools.length > 2) {
              expect(at, label).toBeGreaterThanOrEqual(INSTRUCTIONS_KEPT_BY_EVERY_CLIENT);
            }
          }
          const others = tools
            .flatMap((name) => TOOL_GROUPS.get(name) ?? [name])
            .filter((name) => name !== "issues_apply_update");
          expect(withoutApply(instructions), label).toBe(
            createRedmineTools(
              {
                baseUrl: "http://redmine.test",
                auth: { apiKey: "k" },
                access,
                version,
                fetch: refuse,
              },
              { tools: others },
            ).instructions,
          );
          checked += 1;
        }
      }
    }
    expect(checked).toBeGreaterThan(100);
  });

  test("explains paging only when it lists a list tool", () => {
    const instructions = (tools: ReadonlyArray<string>) =>
      createRedmineTools(
        { baseUrl: "http://redmine.test", auth: { apiKey: "test-key" }, fetch: refuse },
        { tools },
      ).instructions;
    expect(instructions(["attachments_upload", "issues_get"])).not.toContain("List tools return");
    expect(instructions(["attachments_upload", "issues_get"])).not.toContain("next_offset until");
    expect(instructions(["issues_get", "news_list"])).toContain(
      "List tools return {items, total_count, offset, limit, next_offset}.",
    );
    for (const access of ACCESS) {
      const textile = createRedmineTools(
        { baseUrl: "http://redmine.test", auth: { apiKey: "test-key" }, access, fetch: refuse },
        { tools: ["attachments_download"], textFormatting: "textile" },
      ).instructions;
      expect(textile).toContain("This Redmine renders text as Textile");
      expect(textile).toContain("attachments_download carries a file from Redmine.");
      expect(textile).not.toContain("List tools return");
    }
  });

  test("says which lists leave out heavy fields without naming issues_list", () => {
    const redmine = createRedmineTools(
      { baseUrl: "http://redmine.test", auth: { apiKey: "test-key" }, fetch: refuse },
      { tools: ["time_entries"] },
    );
    expect(redmine.instructions).toContain(
      "List tools with no fields input leave out description, notes, text, comments, journals, changesets from their items.",
    );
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

  test.each([
    ["issues_update", { issue_id: 1, notes: "Done." }],
    ["issues_transition", { issue_id: 1, status: 3, notes: "Done." }],
  ] as const)(
    "%s with notes reads nothing before read-only access refuses it",
    async (name, input) => {
      const sent: Array<string> = [];
      const { call } = tools("read-only", async (request) => {
        sent.push(String(request));
        return json({});
      });
      const result = await call(name, input);
      expect(result.isError).toBe(true);
      expect(result.content[0]).toMatchObject({
        text: expect.stringContaining('"read-only" access mode refuses'),
      });
      expect(sent).toEqual([]);
    },
  );

  test.each(ACCESS)(
    "marks issue_context and reference_data to load upfront, and no other tool, in %s access",
    (access) => {
      const both = ["issue_context", "reference_data"];
      for (const [selection, expected] of [
        [undefined, both],
        [["workflow"], both],
        [["reference_data", "issues"], ["reference_data"]],
        [["issues"], []],
      ] as const) {
        const redmine = createRedmineTools(
          { baseUrl: "http://redmine.test", auth: { apiKey: "test-key" }, access, fetch: refuse },
          { tools: selection },
        );
        const upfront = redmine.tools
          .filter((tool) => tool.alwaysLoad === true)
          .map((tool) => tool.name);
        expect(upfront, `${selection}`).toEqual(expected);
      }
    },
  );

  test("gives the tools that the result budget cuts the budget plus 1,000 characters, and no other tool", () => {
    for (const [maxResultBytes, chars] of [
      [undefined, 33_000],
      [1000, 2000],
      [60_000, 61_000],
      [499_000, 500_000],
    ] as const) {
      const { tools } = createRedmineTools(
        { baseUrl: "http://redmine.test", auth: { apiKey: "test-key" }, fetch: refuse },
        { maxResultBytes },
      );
      const budgeted = tools.filter(
        (tool) =>
          [
            "issue_context",
            "text_read",
            "reference_data",
            "issues_get",
            "raw_request",
            "wiki_get",
            "wiki_get_version",
            "wiki_get_start_page",
            "attachments_download",
          ].includes(tool.name) || Object.hasOwn(tool.outputSchema.properties ?? {}, "next_offset"),
      );
      expect(budgeted.map((tool) => tool.name)).toEqual(
        expect.arrayContaining([
          "issue_context",
          "reference_data",
          "issues_get",
          "raw_request",
          "wiki_get",
          "attachments_download",
          "issues_list",
          "time_entries_list",
        ]),
      );
      for (const tool of tools) {
        expect(tool.maxResultChars, tool.name).toBe(budgeted.includes(tool) ? chars : undefined);
      }
    }
  });

  test.each(ACCESS)(
    "lists text_read in %s mode beside any tool that returns ranges, and only then",
    (access) => {
      const names = (tools: ReadonlyArray<string>) =>
        createRedmineTools(
          { baseUrl: "http://redmine.test", auth: { apiKey: "test-key" }, access, fetch: refuse },
          { tools },
        ).tools.map((tool) => tool.name);
      expect(names(["issues_get"])).toEqual(["text_read", "issues_get"]);
      expect(names(["wiki"])).toEqual(
        ["text_read", ...TOOL_GROUPS.get("wiki")!].filter((name) => names([name]).includes(name)),
      );
      for (const name of ["wiki_get", "wiki_get_version", "wiki_get_start_page", "issue_context"]) {
        expect(names([name])).toContain("text_read");
      }
      expect(names(["time_entries"])).not.toContain("text_read");
      expect(names(["text_read"])).toEqual(["text_read"]);
      expect(names(["workflow"]).filter((name) => name === "text_read")).toEqual(["text_read"]);
    },
  );

  test("lists only the tools that tools selects, and refuses the others without a request", async () => {
    const redmine = createRedmineTools(
      { baseUrl: "http://redmine.test", auth: { apiKey: "test-key" }, fetch: refuse },
      { tools: ["workflow", "issues_get"] },
    );
    const names = redmine.tools.map((tool) => tool.name);
    expect(names).toContain("issue_context");
    expect(names).toContain("issues_get");
    expect(names).not.toContain("issues_list");
    expect(redmine.instructions).not.toMatch(/issues_list/);
    const result = await redmine.call("issues_list", {});
    expect(result.isError).toBe(true);
    expect(JSON.parse(result.content[1]?.type === "text" ? result.content[1].text : "")).toEqual({
      kind: "not_listed",
      tool: "issues_list",
      group: "issues",
    });
  });

  test.each([[["nope"]], [[]]])("throws a TypeError for tools %j", (names) => {
    expect(() =>
      createRedmineTools(
        { baseUrl: "http://redmine.test", auth: { apiKey: "test-key" }, fetch: refuse },
        { tools: names },
      ),
    ).toThrow(TypeError);
  });

  test("throws an UnknownToolError for a name that is not a tool", async () => {
    const thrown = await tools("full", refuse)
      .call("issues_fly", {})
      .catch((error: unknown) => error);
    expect(UnknownToolError.is(thrown)).toBe(true);
    expect(thrown).toBeInstanceOf(TypeError);
    expect(thrown).toMatchObject({ tool: "issues_fly", message: "Unknown tool: issues_fly" });
    const fromAnotherCopy = Object.defineProperty(
      new TypeError("Unknown tool: issues_fly"),
      Symbol.for("@redmine-ts/toolkit/UnknownToolError"),
      { value: true },
    );
    expect(UnknownToolError.is(fromAnotherCopy)).toBe(true);
    expect(UnknownToolError.is(new TypeError("Unknown tool: issues_fly"))).toBe(false);
  });

  test("call passes {} when args is left out", async () => {
    const sent: Array<string> = [];
    const result = await tools("full", (input) => {
      sent.push(new URL(String(input)).pathname);
      return Promise.resolve(
        json({
          user: {
            id: 3,
            login: "jsmith",
            firstname: "John",
            lastname: "Smith",
            created_on: "2026-10-01T10:00:00Z",
            updated_on: "2026-10-01T10:00:00Z",
            last_login_on: null,
            passwd_changed_on: null,
          },
        }),
      );
    }).call("users_current");
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ id: 3, login: "jsmith" });
    expect(sent).toEqual(["/users/current.json"]);
  });

  test("call aborts the request to Redmine and rejects when its signal aborts", async () => {
    const sent: Array<AbortSignal> = [];
    const hold: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        const signal = init?.signal ?? new AbortController().signal;
        sent.push(signal);
        signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      });
    const cancel = new AbortController();
    const reason = new Error("cancelled");
    const call = tools("full", hold).call("issues_list", {}, { signal: cancel.signal });
    await expect.poll(() => sent.length).toBe(1);
    cancel.abort(reason);
    await expect(call).rejects.toBe(reason);
    expect(sent[0]?.aborted).toBe(true);
  });

  test("news_create sends no write when its signal aborts during the read before it", async () => {
    const sent: Array<string> = [];
    const answer: typeof fetch = (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      sent.push(`${init?.method ?? "GET"} ${url.pathname}`);
      if (init?.method === "POST") {
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      return new Promise((_resolve, reject) => {
        const signal = init?.signal ?? new AbortController().signal;
        signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      });
    };
    const cancel = new AbortController();
    const reason = new Error("cancelled");
    const call = tools("full", answer).call(
      "news_create",
      { project_id: "web", title: "Release", description: "Notes", uploads: [{ token: "1.0a" }] },
      { signal: cancel.signal },
    );
    await expect.poll(() => sent.length).toBe(1);
    cancel.abort(reason);
    await expect(call).rejects.toBe(reason);
    expect(sent).toEqual(["GET /projects/web/news.json"]);
  });

  test("call rejects without a request when its signal is already aborted", async () => {
    const cancel = new AbortController();
    const reason = new Error("cancelled");
    cancel.abort(reason);
    const redmine = tools("full", refuse);
    await expect(redmine.call("issues_get", {}, { signal: cancel.signal })).rejects.toBe(reason);
    await expect(
      redmine.call("issues_get", { issue_id: 7 }, { signal: cancel.signal }),
    ).rejects.toBe(reason);
  });

  test("call rejects an unknown name with the reason of an aborted signal", async () => {
    const cancel = new AbortController();
    const reason = new Error("cancelled");
    cancel.abort(reason);
    await expect(
      tools("full", refuse).call("issues_fly", {}, { signal: cancel.signal }),
    ).rejects.toBe(reason);
  });

  test("call reports no refused call when its signal aborts before the refusal lands", async () => {
    const observed: Array<string> = [];
    const cancel = new AbortController();
    const reason = new Error("cancelled");
    const call = createRedmineTools(
      {
        baseUrl: "http://redmine.test",
        auth: { apiKey: "test-key" },
        access: "read-only",
        fetch: refuse,
      },
      { observe: (observation) => observed.push(observation.kind) },
    ).call("raw_request", { method: "DELETE", path: "/issues/7.json" }, { signal: cancel.signal });
    cancel.abort(reason);
    await expect(call).rejects.toBe(reason);
    expect(observed).toEqual([]);
  });

  test("call rejects when its signal aborts after Redmine took the write", async () => {
    const sent: Array<string> = [];
    const fetch: typeof globalThis.fetch = (input, init) => {
      const method = init?.method ?? "GET";
      sent.push(`${method} ${new URL(String(input)).pathname}`);
      if (method === "PUT") {
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      if (!sent.includes("PUT /issues/7.json")) {
        return Promise.resolve(json({ issue: { id: 7, journals: [] } }));
      }
      const signal = init?.signal ?? new AbortController().signal;
      return new Promise((_resolve, reject) => {
        signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      });
    };
    const cancel = new AbortController();
    const reason = new Error("cancelled");
    const call = tools("full", fetch).call(
      "issues_update",
      { issue_id: 7, notes: "Fixed" },
      { signal: cancel.signal },
    );
    await expect.poll(() => sent.at(-1)).toBe("GET /users/current.json");
    cancel.abort(reason);
    await expect(call).rejects.toBe(reason);
    expect(sent).toEqual([
      "GET /issues/7.json",
      "PUT /issues/7.json",
      "GET /issues/7.json",
      "GET /users/current.json",
    ]);
  });

  test.each([null, "issue 7", [7], 7, true])(
    "call refuses %j as arguments as the validator does",
    async (args) => {
      const result = await tools("full", refuse).call("issues_get", asInput(args));
      expect(result.isError).toBe(true);
      expect(result.content).toEqual([
        {
          type: "text",
          text: expect.stringMatching(
            /^Invalid input for issues_get: .*must be object.*Nothing was sent\.$/,
          ),
        },
        { type: "text", text: expect.stringContaining('"kind":"invalid_input"') },
      ]);
    },
  );

  test("call rejects when its signal aborts while the access mode refuses the call", async () => {
    const cancel = new AbortController();
    const reason = new Error("cancelled");
    const redmine = createRedmineTools(
      {
        baseUrl: "http://redmine.test",
        auth: { apiKey: "test-key" },
        access: "read-only",
        fetch: refuse,
      },
      {
        observe: (observation) => {
          if (observation.kind === "refused") {
            cancel.abort(reason);
          }
        },
      },
    );
    const call = redmine.call("issues_delete", { issue_id: 7 }, { signal: cancel.signal });
    await expect(call).rejects.toBe(reason);
  });
});
