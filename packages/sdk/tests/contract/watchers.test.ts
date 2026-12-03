import { expect, it } from "vite-plus/test";
import { clientFor, cleanups, describeServers, freshProject, sorted, unique } from "./helpers.ts";

describeServers("watchers", (server) => {
  const admin = clientFor(server);
  const cleanup = cleanups();

  /** A project with two members who may watch its issues, and two issues in it. */
  async function setup() {
    const project = await freshProject(admin, cleanup, "watch");
    const developer = (await admin.roles.list().all()).find((r) => r.name === "Developer");
    if (!developer) throw new Error("the seeded server has no Developer role");
    const users = [];
    for (let i = 0; i < 2; i++) {
      const login = unique("watcher");
      const user = await admin.users.create({
        login,
        firstname: "Contract",
        lastname: login,
        mail: `${login}@example.net`,
        password: "contract-pass-1",
      });
      cleanup.add(() => admin.users.delete({ user_id: user.id }));
      users.push(user.id);
    }
    await admin.memberships.create({
      project_id: project.id,
      user_ids: users,
      role_ids: [developer.id],
    });
    const issues = [
      await admin.issues.create({ project_id: project.id, subject: unique("watched") }),
      await admin.issues.create({ project_id: project.id, subject: unique("watched") }),
    ];
    return { users, issues: issues.map((i) => i.id) };
  }

  const watchers = async (issue_id: number, users: readonly number[]) =>
    sorted(
      (await admin.issues.get({ issue_id, include: ["watchers"] })).watchers
        .map((w) => w.id)
        .filter((id) => users.includes(id)),
    );

  it("issues.addWatcher adds one user_id or several user_ids", async () => {
    const { users, issues } = await setup();
    const [one, two] = issues as [number, number];

    await admin.issues.addWatcher({ issue_id: one, user_id: users[0]! });
    await admin.issues.addWatcher({ issue_id: two, user_ids: users });

    expect(await watchers(one, users)).toEqual([users[0]]);
    expect(await watchers(two, users)).toEqual(sorted(users));
  });

  it("watchers.add and watchers.remove change several issues at once", async () => {
    const { users, issues } = await setup();

    await admin.watchers.add({ object_type: "issue", object_id: issues, user_ids: users });
    for (const issue of issues) expect(await watchers(issue, users)).toEqual(sorted(users));

    await admin.watchers.remove({ object_type: "issue", object_id: issues, user_id: users[0]! });
    for (const issue of issues) expect(await watchers(issue, users)).toEqual([users[1]]);
  });
});
