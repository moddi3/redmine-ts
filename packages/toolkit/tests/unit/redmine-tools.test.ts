import type { Access } from "@redmine-ts/sdk";
import { describe, expect, test } from "vite-plus/test";
import { createRedmineTools, UnknownToolError } from "../../src/index.ts";
import type { Tier } from "../../src/index.ts";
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
});
