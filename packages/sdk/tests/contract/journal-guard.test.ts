import { assert, beforeAll, expect, it } from "vite-plus/test";
import { createRedmine, RedmineError } from "../../src/index.ts";
import { cleanups, clientFor, describeServers, freshProject, recorder, unique } from "./helpers.ts";

describeServers("issue updates with expect", (server) => {
  const wire = recorder();
  const admin = clientFor(server, "admin", { onEvent: wire.onEvent });
  const cleanup = cleanups();
  let project = 0;
  let reporter = 0;

  beforeAll(async () => {
    project = (await freshProject(admin, cleanup, "jg")).id;
    const role = (await admin.roles.list().all()).find((r) => r.name === "Reporter");
    assert(role, "the seeded server has no Reporter role");
    const { permissions } = await admin.roles.get({ role_id: role.id });
    // The private-note case needs a role that adds notes and cannot read other users' private notes.
    expect(permissions).toEqual(expect.arrayContaining(["view_issues", "add_issue_notes"]));
    expect(permissions).not.toContain("view_private_notes");
    reporter = role.id;
  });

  async function newIssue() {
    const issue = await admin.issues.create({ project_id: project, subject: unique("jg") });
    cleanup.add(() => admin.issues.delete({ issue_id: issue.id }));
    return issue.id;
  }

  async function note(issue_id: number, notes: string, private_notes = false) {
    await admin.issues.update({ issue_id, notes, private_notes });
    const { journals } = await admin.issues.get({ issue_id, include: ["journals"] });
    return Math.max(...journals.map((j) => j.id));
  }

  async function member(pref: { comments_sorting: "asc" | "desc" }) {
    const login = unique("jg-user");
    const user = await admin.users.create({
      login,
      firstname: "Journal",
      lastname: "Guard",
      mail: `${login}@example.net`,
      password: "contract-pass-1",
      pref,
    });
    cleanup.add(() => admin.users.delete({ user_id: user.id }));
    await admin.memberships.create({
      project_id: project,
      user_id: user.id,
      role_ids: [reporter],
    });
    const { api_key } = await admin.users.get({ user_id: user.id });
    assert(api_key, "the admin reads the new user's API key");
    return { login, apiKey: api_key };
  }

  const writesSince = (from: number) =>
    wire
      .requests()
      .slice(from)
      .filter((r) => r.method !== "GET");

  it("a stale proof refuses, sends no PUT and leaves the issue as it was", async () => {
    const issue_id = await newIssue();
    const seen = await note(issue_id, "first");
    const newer = await note(issue_id, "second");
    const { subject } = await admin.issues.get({ issue_id });
    const before = wire.requests().length;

    const error = await admin.issues
      .update({ issue_id, subject: "overwritten", expect: { last_journal_id: seen } })
      .catch((updateError: unknown) => updateError);

    assert(RedmineError.is(error, "conflict") && "reason" in error.data);
    expect(error.data).toMatchObject({
      reason: "journals_since",
      issue_id,
      last_journal_id: seen,
      newest_journal_id: newer,
    });
    expect(error.data.journals.map((j) => [j.id, j.notes])).toEqual([[newer, "second"]]);
    expect(writesSince(before)).toEqual([]);
    const after = await admin.issues.get({ issue_id, include: ["journals"] });
    expect(after.subject).toBe(subject);
    expect(after.journals.map((j) => j.id).at(-1)).toBe(newer);
  });

  it("a current proof writes", async () => {
    const issue_id = await newIssue();
    const newest = await note(issue_id, "only");

    await admin.issues.update({
      issue_id,
      subject: "with proof",
      expect: { last_journal_id: newest },
    });

    expect((await admin.issues.get({ issue_id })).subject).toBe("with proof");
  });

  it("0 writes on an issue with no journals", async () => {
    const issue_id = await newIssue();

    await admin.issues.update({ issue_id, subject: "first edit", expect: { last_journal_id: 0 } });

    expect((await admin.issues.get({ issue_id })).subject).toBe("first edit");
  });

  it("no proof writes over journals it never read", async () => {
    const issue_id = await newIssue();
    await note(issue_id, "unread");

    await admin.issues.update({ issue_id, subject: "no proof" });

    expect((await admin.issues.get({ issue_id })).subject).toBe("no proof");
  });

  it("a proof naming a journal whose notes were emptied refuses as journal_unknown", async () => {
    const issue_id = await newIssue();
    const kept = await note(issue_id, "kept");
    const emptied = await note(issue_id, "to be emptied");
    await admin.journals.update({ journal_id: emptied, notes: "" });
    const before = wire.requests().length;

    const error = await admin.issues
      .update({ issue_id, subject: "stale", expect: { last_journal_id: emptied } })
      .catch((updateError: unknown) => updateError);

    assert(RedmineError.is(error, "conflict"));
    expect(error.data).toMatchObject({
      reason: "journal_unknown",
      last_journal_id: emptied,
      newest_journal_id: kept,
    });
    expect(writesSince(before)).toEqual([]);
  });

  it("another user's private note does not refuse a key that cannot read it", async () => {
    const issue_id = await newIssue();
    const shared = await note(issue_id, "public");
    const hidden = await note(issue_id, "private", true);
    expect(hidden).toBeGreaterThan(shared);
    const { apiKey } = await member({ comments_sorting: "asc" });
    const viewer = createRedmine({ baseUrl: server.baseUrl, auth: { apiKey } });
    const { journals } = await viewer.issues.get({ issue_id, include: ["journals"] });
    expect(journals.map((j) => j.id)).toEqual([shared]);

    await viewer.issues.update({
      issue_id,
      notes: "seen what I can see",
      expect: { last_journal_id: shared },
    });

    const after = await admin.issues.get({ issue_id, include: ["journals"] });
    expect(after.journals.at(-1)?.notes).toBe("seen what I can see");
  });

  it("a user who reads comments newest first gets the right verdict through as", async () => {
    const issue_id = await newIssue();
    const older = await note(issue_id, "older");
    const newer = await note(issue_id, "newer");
    const { login } = await member({ comments_sorting: "desc" });
    const desc = createRedmine({
      baseUrl: server.baseUrl,
      auth: { apiKey: server.adminKey },
      normalize: false,
    }).with({ as: login });
    const { journals } = await desc.issues.get({ issue_id, include: ["journals"] });
    expect(journals.map((j) => j.id)).toEqual([newer, older]);

    const stale = await desc.issues
      .update({ issue_id, notes: "stale", expect: { last_journal_id: older } })
      .catch((updateError: unknown) => updateError);
    await desc.issues.update({ issue_id, notes: "current", expect: { last_journal_id: newer } });

    assert(RedmineError.is(stale, "conflict"));
    expect(stale.data).toMatchObject({ reason: "journals_since", newest_journal_id: newer });
    const after = await admin.issues.get({ issue_id, include: ["journals"] });
    expect(after.journals.map((j) => j.notes)).toEqual(["older", "newer", "current"]);
  });

  it("transition reads journals and statuses in one GET, and refuses on a newer journal", async () => {
    const issue_id = await newIssue();
    const seen = await note(issue_id, "first");
    await note(issue_id, "second");
    const { allowed_statuses, status } = await admin.issues.get({
      issue_id,
      include: ["allowed_statuses"],
    });
    const target = allowed_statuses.find((s) => s.id !== status.id);
    assert(target, "admin has no status to move to");
    const before = wire.requests().length;

    const error = await admin.issues
      .transition({ issue_id, status_id: target.id, expect: { last_journal_id: seen } })
      .catch((transitionError: unknown) => transitionError);

    assert(RedmineError.is(error, "conflict"));
    expect(error.data).toMatchObject({ reason: "journals_since", issue_id });
    const sent = wire.requests().slice(before);
    expect(sent.map((r) => r.method)).toEqual(["GET"]);
    expect(new URL(sent[0]!.url).searchParams.get("include")).toBe("journals,allowed_statuses");
    expect((await admin.issues.get({ issue_id })).status.id).toBe(status.id);
  });

  it("transition with a current proof makes one GET and the PUT", async () => {
    const issue_id = await newIssue();
    const newest = await note(issue_id, "only");
    const { allowed_statuses, status } = await admin.issues.get({
      issue_id,
      include: ["allowed_statuses"],
    });
    const target = allowed_statuses.find((s) => s.id !== status.id);
    assert(target, "admin has no status to move to");
    const before = wire.requests().length;

    await admin.issues.transition({
      issue_id,
      status_id: target.id,
      expect: { last_journal_id: newest },
    });

    expect(
      wire
        .requests()
        .slice(before)
        .map((r) => r.method),
    ).toEqual(["GET", "PUT"]);
    expect((await admin.issues.get({ issue_id })).status.id).toBe(target.id);
  });
});
