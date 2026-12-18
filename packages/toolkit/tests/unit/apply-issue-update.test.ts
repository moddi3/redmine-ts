import { createRedmine } from "@redmine-ts/sdk";
import { describe, expect, test } from "vite-plus/test";
import { applyIssueUpdate, createLookups } from "../../src/workflows.ts";
import type { IssueUpdateToApply } from "../../src/workflows.ts";
import { setup } from "./fake-redmine.ts";
import type { FakeOptions } from "./fake-redmine.ts";

function apply(
  update: Omit<IssueUpdateToApply, "issue_id">,
  options: FakeOptions & {
    fetch?: (fake: typeof globalThis.fetch) => typeof globalThis.fetch;
  } = {},
) {
  const fake = setup(options);
  const fetch = options.fetch?.(fake.config.fetch) ?? fake.config.fetch;
  const rm = createRedmine({ ...fake.config, fetch, retry: false });
  return { ...fake, result: applyIssueUpdate(rm, createLookups(rm)(), { issue_id: 7, ...update }) };
}

/** Answers every GET after the update with `status`, or only the reads of journals before it. */
function failing(status: number, when: "after" | "journals before") {
  return (fake: typeof globalThis.fetch): typeof globalThis.fetch => {
    let wrote = false;
    return async (input, init) => {
      const request = new Request(input, init);
      wrote ||= request.method === "PUT";
      const fails =
        when === "after"
          ? wrote && request.method === "GET"
          : !wrote && request.url.includes("include=journals");
      return fails
        ? new Response("{}", { status, headers: { "content-type": "application/json" } })
        : fake(request);
    };
  };
}

describe("applyIssueUpdate", () => {
  test("writes the update, reads it back, and returns the journal of the notes", async () => {
    const { result, updates } = apply({
      status: "in progress",
      assignee: "isidorov",
      subject: "Login fails on Safari",
      notes: "Taking this.",
    });
    expect(await result).toEqual({
      outcome: "written",
      issue: { id: 7, subject: "Login fails on Safari", project: { id: 1, name: "Web" } },
      picks: [
        {
          field: "assignee",
          given: "isidorov",
          id: 11,
          name: "Ivan Sidorov",
          login: "isidorov",
          by: "login",
        },
      ],
      changes: {
        status_id: 2,
        assigned_to_id: 11,
        subject: "Login fails on Safari",
        notes: "Taking this.",
      },
      diff: [
        { field: "subject", from: "Login fails", to: "Login fails on Safari" },
        { field: "status", from: { id: 1, name: "New" }, to: { id: 2, name: "In Progress" } },
        {
          field: "assignee",
          from: null,
          to: { id: 11, name: "Ivan Sidorov", login: "isidorov" },
        },
      ],
      not_applied: [],
      journal: { id: 500, note: 1 },
    });
    expect(updates).toHaveLength(1);
  });

  test("returns the refusals and sends nothing when a name is refused", async () => {
    const { result, sent } = apply({ status: "Closed", notes: "Done." });
    expect(await result).toMatchObject({
      outcome: "refused",
      issue: { id: 7 },
      refusals: [{ field: "status", given: "Closed", kind: "transition_not_allowed" }],
    });
    expect(sent.filter((line) => !line.startsWith("GET "))).toEqual([]);
  });

  test("sends nothing when nothing changes, and treats blank notes as absent", async () => {
    const { result, sent } = apply({ status: "New", subject: "Login fails", notes: "  " });
    expect(await result).toEqual({
      outcome: "unchanged",
      issue: { id: 7, subject: "Login fails", project: { id: 1, name: "Web" } },
      picks: [],
    });
    expect(sent.filter((line) => !line.startsWith("GET "))).toEqual([]);
  });

  test("lists what Redmine left out, with the value the issue holds", async () => {
    const { result } = apply(
      { status: "in progress", priority: "High", notes: "Raising it." },
      { dropped: ["status_id", "notes"] },
    );
    const applied = await result;
    expect(applied).toMatchObject({
      outcome: "written",
      diff: [{ field: "priority", to: { id: 3, name: "High" } }],
      not_applied: [
        { field: "status", wanted: { id: 2, name: "In Progress" }, actual: { id: 1, name: "New" } },
        { field: "notes", wanted: "Raising it." },
      ],
    });
    expect(applied).not.toHaveProperty("journal");
    expect(applied).not.toHaveProperty("unverified");
  });

  test('returns unverified "issue" and the changes sent when reading the issue back fails', async () => {
    const { result, updates } = apply({ status: "In Progress" }, { fetch: failing(404, "after") });
    expect(await result).toMatchObject({
      outcome: "written",
      issue: { id: 7, subject: "Login fails" },
      diff: [{ field: "status", to: { id: 2, name: "In Progress" } }],
      not_applied: [],
      unverified: "issue",
    });
    expect(updates).toEqual([{ status_id: 2 }]);
  });

  test('returns unverified "notes" when the journals before the write could not be read', async () => {
    const { result, updates } = apply(
      { notes: "Taking this." },
      { fetch: failing(500, "journals before") },
    );
    const applied = await result;
    expect(applied).toMatchObject({
      outcome: "written",
      diff: [],
      not_applied: [],
      unverified: "notes",
    });
    expect(applied).not.toHaveProperty("journal");
    expect(updates).toEqual([{ notes: "Taking this." }]);
  });
});
