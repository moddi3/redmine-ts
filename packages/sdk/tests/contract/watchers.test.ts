import { expect, it } from "vite-plus/test";
import { RedmineError } from "../../src/index.ts";
import { clientFor, cleanups, describeServers, freshProject, sorted, unique } from "./helpers.ts";

describeServers("watchers", (server) => {
  const admin = clientFor(server);
  const cleanup = cleanups();

  async function role(name: string): Promise<number> {
    const found = (await admin.roles.list().all()).find((r) => r.name === name);
    if (!found) {
      throw new Error(`the seeded server has no ${name} role`);
    }
    return found.id;
  }

  async function newUser() {
    const login = unique("watcher");
    const user = await admin.users.create({
      login,
      firstname: "Contract",
      lastname: login,
      mail: `${login}@example.net`,
      password: "contract-pass-1",
    });
    cleanup.add(() => admin.users.delete({ user_id: user.id }));
    return user;
  }

  async function setup() {
    const project = await freshProject(admin, cleanup, "watch");
    const users = [(await newUser()).id, (await newUser()).id];
    await admin.memberships.create({
      project_id: project.id,
      user_ids: users,
      role_ids: [await role("Developer")],
    });
    const issues = [
      await admin.issues.create({ project_id: project.id, subject: unique("watched") }),
      await admin.issues.create({ project_id: project.id, subject: unique("watched") }),
    ];
    return { project: project.id, users, issues: issues.map((i) => i.id) };
  }

  const watchers = async (issue_id: number, users: ReadonlyArray<number>) =>
    sorted(
      (await admin.issues.get({ issue_id, include: ["watchers"] })).watchers
        .map((w) => w.id)
        .filter((id) => users.includes(id)),
    );

  it("issues.addWatcher adds one user_id or several user_ids", async () => {
    const { users, issues } = await setup();
    const one = issues[0]!;
    const two = issues[1]!;

    await admin.issues.addWatcher({ issue_id: one, user_id: users[0]! });
    await admin.issues.addWatcher({ issue_id: two, user_ids: users });

    expect(await watchers(one, users)).toEqual([users[0]]);
    expect(await watchers(two, users)).toEqual(sorted(users));
  });

  it("watchers.add and watchers.remove change several issues at once", async () => {
    const { users, issues } = await setup();

    await admin.watchers.add({ object_type: "issue", object_id: issues, user_ids: users });
    for (const issue of issues) {
      expect(await watchers(issue, users)).toEqual(sorted(users));
    }

    await admin.watchers.remove({ object_type: "issue", object_id: issues, user_id: users[0]! });
    for (const issue of issues) {
      expect(await watchers(issue, users)).toEqual([users[1]]);
    }
  });

  // The seeded Manager role has add_issue_watchers and delete_issue_watchers, and Developer has neither.
  it("watchers.add and watchers.remove need the watcher permissions, not admin rights", async () => {
    const { project, users, issues } = await setup();
    const member = async (roleName: string) => {
      const user = await newUser();
      await admin.memberships.create({
        project_id: project,
        user_id: user.id,
        role_ids: [await role(roleName)],
      });
      return admin.with({ as: user.login });
    };
    const manager = await member("Manager");
    const developer = await member("Developer");
    const add = { object_type: "issue", object_id: issues, user_ids: users } as const;
    const remove = { object_type: "issue", object_id: issues, user_id: users[0]! } as const;

    await manager.watchers.add(add);
    for (const issue of issues) {
      expect(await watchers(issue, users)).toEqual(sorted(users));
    }
    await manager.watchers.remove(remove);
    for (const issue of issues) {
      expect(await watchers(issue, users)).toEqual([users[1]]);
    }

    const refused = async (call: Promise<unknown>) =>
      RedmineError.is(await call.catch((error: unknown) => error), "forbidden");
    expect(await refused(developer.watchers.add(add))).toBe(true);
    expect(await refused(developer.watchers.remove({ ...remove, user_id: users[1]! }))).toBe(true);
    for (const issue of issues) {
      expect(await watchers(issue, users)).toEqual([users[1]]);
    }
  });
});
