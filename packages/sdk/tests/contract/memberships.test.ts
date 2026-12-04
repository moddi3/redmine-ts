import { beforeAll, expect, it } from "vite-plus/test";
import { RedmineError } from "../../src/index.ts";
import { clientFor, cleanups, describeServers, freshProject, sorted, unique } from "./helpers.ts";

describeServers("memberships", (server) => {
  const admin = clientFor(server);
  const cleanup = cleanups();

  let developer: number;
  beforeAll(async () => {
    const role = (await admin.roles.list().all()).find((r) => r.name === "Developer");
    if (!role) {
      throw new Error("the seeded server has no Developer role");
    }
    developer = role.id;
  });

  async function newUser() {
    const login = unique("member");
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

  it("creates one membership for each of user_ids and answers with the first", async () => {
    const project = await freshProject(admin, cleanup, "members");
    const [first, second] = [await newUser(), await newUser()];

    const created = await admin.memberships.create({
      project_id: project.id,
      user_ids: [first.id, second.id],
      role_ids: [developer],
    });

    expect(created.user?.id).toBe(first.id);
    const members = await admin.memberships.list({ project_id: project.id }).all();
    expect(sorted(members.flatMap((m) => (m.user ? [m.user.id] : [])))).toEqual(
      sorted([first.id, second.id]),
    );
  });

  it("an empty role_ids answers 422 and still deletes the membership", async () => {
    const project = await freshProject(admin, cleanup, "members");
    const user = await newUser();
    const created = await admin.memberships.create({
      project_id: project.id,
      user_id: user.id,
      role_ids: [developer],
    });

    const error = await admin.memberships
      .update({ membership_id: created.id, role_ids: [] })
      .catch((validationError: unknown) => validationError);

    expect(RedmineError.is(error, "validation")).toBe(true);
    const gone = await admin.memberships
      .get({ membership_id: created.id })
      .catch((notFoundError: unknown) => notFoundError);
    expect(RedmineError.is(gone, "not_found")).toBe(true);
  });
});
