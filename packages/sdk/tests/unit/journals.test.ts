import { assert, describe, expect, test, vi } from "vite-plus/test";
import type { RedmineConfig } from "../../src/core/config.ts";
import { RedmineError } from "../../src/core/errors.ts";
import { journalsAfter } from "../../src/core/journals.ts";
import { createRedmine } from "../../src/redmine.ts";
import {
  BASE_URL,
  empty,
  exceptGuard,
  failure,
  fakeFetch,
  hang,
  json,
  keyOf,
} from "./fixtures/fake-fetch.ts";
import type { Recorded, Responder } from "./fixtures/fake-fetch.ts";
import { asFixtureRedmine } from "./fixtures/registry.ts";

vi.mock("../../src/generated/ops.ts", async () => ({
  ops: (await import("./fixtures/registry.ts")).ops,
}));
vi.mock("../../src/generated/slots.ts", async () => ({
  SLOTS: (await import("./fixtures/registry.ts")).SLOTS,
}));

const SECRET_NOTE = "the password is hunter2";

const journal = (id: number, notes = `note ${id}`) => ({
  id,
  user: { id: 1, name: "Someone" },
  notes,
  created_on: "2026-12-18T10:00:00Z",
  updated_on: "2026-12-18T10:00:00Z",
  private_notes: false,
  details: [],
});

function client(respond: Responder, config: Partial<RedmineConfig> = {}) {
  const fake = fakeFetch(respond);
  const rm = asFixtureRedmine(
    createRedmine({
      baseUrl: BASE_URL,
      auth: { apiKey: "secret-key" },
      fetch: fake.fetch,
      retry: false,
      ...config,
    }),
  );
  return { rm, requests: fake.requests };
}

/** GET answers the issue with these journals, in this order; anything else succeeds empty. */
const issueWith =
  (
    journals: ReadonlyArray<ReturnType<typeof journal>>,
    extra: { status?: { id: number }; allowed_statuses?: Array<{ id: number }> } = {},
  ): Responder =>
  (request) =>
    request.method === "GET" ? json({ issue: { id: 42, journals, ...extra } }) : empty();

/** `journals` is not enumerable, so toEqual would skip it. */
function seen(error: RedmineError) {
  assert(RedmineError.is(error, "conflict") && "reason" in error.data);
  return { ...error.data, journals: error.data.journals };
}

const methods = (requests: ReadonlyArray<Recorded>) => requests.map((r) => r.method);

describe("issues.update with expect", () => {
  test("without expect it sends the PUT alone", async () => {
    const { rm, requests } = client(issueWith([journal(7)]));
    await rm.issues.update({ issue_id: 42, notes: "hi" });

    expect(methods(requests)).toEqual(["PUT"]);
  });

  test("expect: undefined counts as no expect", async () => {
    const { rm, requests } = client(issueWith([journal(7)]));
    await rm.issues.update({ issue_id: 42, notes: "hi", expect: undefined });

    expect(methods(requests)).toEqual(["PUT"]);
    expect(requests[0]?.json()).toEqual({ issue: { notes: "hi" } });
  });

  test("a current proof reads the journals, then writes without the proof", async () => {
    const { rm, requests } = client(issueWith([journal(3), journal(7)]));
    await rm.issues.update({ issue_id: 42, notes: "hi", expect: { last_journal_id: 7 } });

    expect(methods(requests)).toEqual(["GET", "PUT"]);
    expect(requests[0]?.url.href).toBe(`${BASE_URL}/issues/42.json?include=journals`);
    expect(requests[1]?.json()).toEqual({ issue: { notes: "hi" } });
  });

  test("a newer journal refuses with kind conflict and sends no PUT", async () => {
    const { rm, requests } = client(issueWith([journal(3), journal(9), journal(7)]));
    const error = await failure(
      rm.issues.update({ issue_id: 42, status_id: 5, expect: { last_journal_id: 3 } }),
    );

    expect(methods(requests)).toEqual(["GET"]);
    expect(error.op).toBe("updateIssue");
    expect(seen(error)).toEqual({
      kind: "conflict",
      reason: "journals_since",
      issue_id: 42,
      last_journal_id: 3,
      newest_journal_id: 9,
      journals: [journal(7), journal(9)],
    });
    expect(error.message).toContain(
      "Refused updateIssue, and nothing was sent: issue 42 has 2 journals newer than journal 3, the newest 9",
    );
    expect(error.message).toContain("expect.last_journal_id 9");
  });

  test("an id that names no visible journal refuses as journal_unknown", async () => {
    const { rm, requests } = client(issueWith([journal(3), journal(9)]));
    const error = await failure(
      rm.issues.update({ issue_id: 42, notes: "hi", expect: { last_journal_id: 5 } }),
    );

    expect(methods(requests)).toEqual(["GET"]);
    expect(error.data).toMatchObject({
      kind: "conflict",
      reason: "journals_since",
      newest_journal_id: 9,
    });

    const gone = client(issueWith([journal(3)]));
    const unknown = await failure(
      gone.rm.issues.update({ issue_id: 42, notes: "hi", expect: { last_journal_id: 5 } }),
    );
    expect(methods(gone.requests)).toEqual(["GET"]);
    expect(seen(unknown)).toEqual({
      kind: "conflict",
      reason: "journal_unknown",
      issue_id: 42,
      last_journal_id: 5,
      newest_journal_id: 3,
      journals: [],
    });
    expect(unknown.message).toContain(
      "journal 5 is not a journal of issue 42 that this user can see",
    );
  });

  test("0 writes on an issue with no journals and refuses on one with any", async () => {
    const none = client(issueWith([]));
    await none.rm.issues.update({ issue_id: 42, notes: "hi", expect: { last_journal_id: 0 } });
    expect(methods(none.requests)).toEqual(["GET", "PUT"]);

    const some = client(issueWith([journal(4)]));
    const error = await failure(
      some.rm.issues.update({ issue_id: 42, notes: "hi", expect: { last_journal_id: 0 } }),
    );
    expect(methods(some.requests)).toEqual(["GET"]);
    expect(error.data).toMatchObject({ reason: "journals_since", newest_journal_id: 4 });
  });

  test("compares ids, not positions, when journals come newest first", async () => {
    const config = { normalize: false };
    const newestFirst = [journal(30), journal(12)];
    const current = client(issueWith(newestFirst), config);
    await current.rm.issues.update({ issue_id: 42, notes: "hi", expect: { last_journal_id: 30 } });
    expect(methods(current.requests)).toEqual(["GET", "PUT"]);

    const stale = client(issueWith(newestFirst), config);
    const error = await failure(
      stale.rm.issues.update({ issue_id: 42, notes: "hi", expect: { last_journal_id: 12 } }),
    );
    expect(methods(stale.requests)).toEqual(["GET"]);
    expect(seen(error)).toMatchObject({ newest_journal_id: 30, journals: [journal(30)] });
  });

  test("the read carries the write's options, X-Redmine-Switch-User included", async () => {
    const { rm, requests } = client(keyOf("admin", issueWith([journal(7)])));
    await rm
      .with({ as: "jsmith" })
      .issues.update({ issue_id: 42, notes: "hi", expect: { last_journal_id: 7 } });

    const sent = exceptGuard(requests);
    expect(methods(sent)).toEqual(["GET", "PUT"]);
    expect(sent.map((r) => r.headers.get("x-redmine-switch-user"))).toEqual(["jsmith", "jsmith"]);
  });

  test("a read-only client refuses before the read, and before it checks the proof", async () => {
    const { rm, requests } = client(issueWith([]), { access: "read-only" });
    for (const proof of [{ last_journal_id: 0 }, { last_journal_id: -1 }]) {
      const error = await failure(rm.issues.update({ issue_id: 42, notes: "hi", expect: proof }));
      expect(error.data).toMatchObject({ kind: "access_denied", method: "PUT" });
    }
    expect(requests).toHaveLength(0);
  });

  test("a no-delete client refuses an update that deletes before the read", async () => {
    const { rm, requests } = client(issueWith([]), { access: "no-delete" });
    const error = await failure(
      rm.issues.update({
        issue_id: 42,
        deleted_attachment_ids: [5],
        expect: { last_journal_id: 0 },
      }),
    );

    expect(error.data).toMatchObject({ kind: "access_denied", deletes: expect.any(String) });
    expect(requests).toHaveLength(0);
  });

  test("a malformed proof is invalid input, and nothing is sent", async () => {
    const { rm, requests } = client(issueWith([]));
    for (const proof of [5, { last_journal_id: -1 }, { last_journal_id: 1.5 }, { id: 3 }]) {
      const error = await failure(rm.issues.update({ issue_id: 42, notes: "hi", expect: proof }));
      expect(error.kind).toBe("invalid_input");
    }
    expect(requests).toHaveLength(0);
  });

  test("an abort during the read rejects as aborted and sends no PUT", async () => {
    const controller = new AbortController();
    const { rm, requests } = client((request) => hang(request));
    const pending = failure(
      rm.issues.update(
        { issue_id: 42, notes: "hi", expect: { last_journal_id: 0 } },
        { signal: controller.signal },
      ),
    );
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    controller.abort();

    expect((await pending).kind).toBe("aborted");
    expect(methods(requests)).toEqual(["GET"]);
  });

  test("a stale proof uploads no inline file", async () => {
    const { rm, requests } = client(issueWith([journal(8)]));
    const error = await failure(
      rm.issues.update({
        issue_id: 42,
        uploads: [{ file: new Uint8Array([1, 2]), filename: "a.txt" }],
        expect: { last_journal_id: 7 },
      }),
    );

    expect(error.data).toMatchObject({ kind: "conflict", reason: "journals_since" });
    expect(methods(requests)).toEqual(["GET"]);
  });

  test("the message and the error's JSON hold no note text, and data.journals still does", async () => {
    const { rm } = client(issueWith([journal(3), journal(9, SECRET_NOTE)]));
    const error = await failure(
      rm.issues.update({ issue_id: 42, notes: "hi", expect: { last_journal_id: 3 } }),
    );

    assert(RedmineError.is(error, "conflict") && "reason" in error.data);
    expect(error.data.journals[0]?.notes).toBe(SECRET_NOTE);
    expect(error.message).not.toContain(SECRET_NOTE);
    expect(JSON.stringify(error)).not.toContain(SECRET_NOTE);
    expect(JSON.stringify(Object.entries(error))).not.toContain(SECRET_NOTE);
    expect(error.toJSON()).toMatchObject({ reason: "journals_since", newest_journal_id: 9 });
    // A logger's copy keeps only the enumerable data, and rebuilding the error from it still works.
    expect(new RedmineError({ ...error.data }).message).toContain(
      "issue 42 has journals newer than journal 3",
    );
  });
});

describe("issues.transition with expect", () => {
  const statuses = { status: { id: 1 }, allowed_statuses: [{ id: 1 }, { id: 2 }] };

  test("asks for journals in its one read, then writes without the proof", async () => {
    const { rm, requests } = client(issueWith([journal(7)], statuses));
    await rm.issues.transition({ issue_id: 42, status_id: 2, expect: { last_journal_id: 7 } });

    expect(methods(requests)).toEqual(["GET", "PUT"]);
    expect(requests[0]?.url.searchParams.get("include")).toBe("journals,allowed_statuses");
    expect(requests[1]?.json()).toEqual({ issue: { status_id: 2 } });
  });

  test("refuses on a newer journal with the one read and no PUT", async () => {
    const { rm, requests } = client(issueWith([journal(7), journal(8)], statuses));
    const error = await failure(
      rm.issues.transition({ issue_id: 42, status_id: 2, expect: { last_journal_id: 7 } }),
    );

    expect(methods(requests)).toEqual(["GET"]);
    expect(error.op).toBe("updateIssue");
    expect(error.data).toMatchObject({
      kind: "conflict",
      reason: "journals_since",
      issue_id: 42,
      newest_journal_id: 8,
    });
  });

  test("without expect it reads only the allowed statuses", async () => {
    const { rm, requests } = client(issueWith([journal(9)], statuses));
    await rm.issues.transition({ issue_id: 42, status_id: 2 });

    expect(requests[0]?.url.searchParams.get("include")).toBe("allowed_statuses");
    expect(methods(requests)).toEqual(["GET", "PUT"]);
  });

  test("a read-only client refuses before the read, and before it checks the proof", async () => {
    const { rm, requests } = client(issueWith([], statuses), { access: "read-only" });
    for (const proof of [{ last_journal_id: 0 }, { last_journal_id: -1 }]) {
      const error = await failure(
        rm.issues.transition({ issue_id: 42, status_id: 2, expect: proof }),
      );
      expect(error.kind).toBe("access_denied");
    }
    expect(requests).toHaveLength(0);
  });

  test("refuses a stale proof even when the issue already has the status and there are no notes", async () => {
    const { rm, requests } = client(issueWith([journal(7), journal(8)], statuses));
    const error = await failure(
      rm.issues.transition({ issue_id: 42, status_id: 1, expect: { last_journal_id: 7 } }),
    );

    expect(error.data).toMatchObject({ kind: "conflict", reason: "journals_since" });
    expect(methods(requests)).toEqual(["GET"]);
  });
});

describe("journalsAfter", () => {
  test("returns the journals above the proof, ascending, and the highest id", () => {
    expect(journalsAfter([{ id: 9 }, { id: 2 }, { id: 5 }], 2)).toEqual({
      refusal: "journals_since",
      journals: [{ id: 5 }, { id: 9 }],
      newest_journal_id: 9,
    });
  });

  test("passes a proof that names the newest journal, and 0 on an empty history", () => {
    expect(journalsAfter([{ id: 9 }, { id: 2 }], 9)).toEqual({
      refusal: null,
      journals: [],
      newest_journal_id: 9,
    });
    expect(journalsAfter([], 0)).toEqual({ refusal: null, journals: [], newest_journal_id: null });
  });

  test("calls an id that names no journal unknown", () => {
    expect(journalsAfter([{ id: 2 }], 4)).toEqual({
      refusal: "journal_unknown",
      journals: [],
      newest_journal_id: 2,
    });
    expect(journalsAfter([], 4).refusal).toBe("journal_unknown");
  });

  test("refuses an id that is not a whole number of 0 or more", () => {
    for (const id of [-1, 1.5, Number.NaN]) {
      expect(() => journalsAfter([], id)).toThrow(/lastJournalId must be the id of a journal/);
    }
  });
});
