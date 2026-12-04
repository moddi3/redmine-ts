import { expect, it } from "vite-plus/test";
import { RedmineError } from "../../src/index.ts";
import type { GetUsersWhere } from "../../src/index.ts";
import { clientFor, cleanups, describeServers, ids, unique } from "./helpers.ts";

describeServers("users", (server) => {
  const admin = clientFor(server);
  const jsmith = clientFor(server, "user");
  const cleanup = cleanups();

  async function newUser(extra: Partial<Parameters<typeof admin.users.create>[0]> = {}) {
    const login = unique("user");
    const user = await admin.users.create({
      login,
      firstname: "Contract",
      lastname: login,
      mail: `${login}@example.net`,
      password: "contract-pass-1",
      ...extra,
    });
    cleanup.add(() => admin.users.delete({ user_id: user.id }));
    return user;
  }

  it("creates a user and reads it back", async () => {
    const created = await newUser();

    const user = await admin.users.get({ user_id: created.id });

    expect(user).toMatchObject({
      id: created.id,
      login: created.login,
      firstname: "Contract",
      mail: `${created.login}@example.net`,
      admin: false,
    });
  });

  it("updates a user", async () => {
    const created = await newUser();

    await admin.users.update({ user_id: created.id, firstname: "Changed", admin: true });

    expect(await admin.users.get({ user_id: created.id })).toMatchObject({
      firstname: "Changed",
      lastname: created.lastname,
      admin: true,
    });
  });

  it("lists users filtered by name", async () => {
    const created = await newUser();
    await newUser();

    const found = await admin.users.list({ name: created.login }).all();

    expect(ids(found)).toEqual([created.id]);
  });

  it("filters by group membership: equals, a list, not, any and none", async () => {
    const member = await newUser();
    const other = await newUser();
    const loner = await newUser();
    const group = async (user_id: number) => {
      const created = await admin.groups.create({ name: unique("group"), user_ids: [user_id] });
      cleanup.add(() => admin.groups.delete({ group_id: created.id }));
      return created.id;
    };
    const first = await group(member.id);
    const second = await group(other.id);
    const mine = new Set([member.id, other.id, loner.id]);
    const listed = async (where: GetUsersWhere) =>
      ids(await admin.users.list({ where }).all())
        .filter((id) => mine.has(id))
        .toSorted((a, b) => a - b);

    expect(await listed({ is_member_of_group: first })).toEqual([member.id]);
    expect(await listed({ is_member_of_group: [first, second] })).toEqual([member.id, other.id]);
    expect(await listed({ is_member_of_group: { not: first } })).toEqual([other.id, loner.id]);
    expect(await listed({ is_member_of_group: { any: true } })).toEqual([member.id, other.id]);
    expect(await listed({ is_member_of_group: { none: true } })).toEqual([loner.id]);
  });

  it("deletes a user and a get afterwards is not_found", async () => {
    const login = unique("gone");
    const created = await admin.users.create({
      login,
      firstname: "Gone",
      lastname: "Soon",
      mail: `${login}@example.net`,
      password: "contract-pass-1",
    });

    await expect(admin.users.delete({ user_id: created.id })).resolves.toBeUndefined();

    const error = await admin.users
      .get({ user_id: created.id })
      .catch((notFoundError: unknown) => notFoundError);
    expect(RedmineError.is(error, "not_found")).toBe(true);
  });

  it("mail_notification only_my_watches is a 7.0 option that 6.1 refuses", async () => {
    const created = await newUser();

    const result = await admin.users
      .update({ user_id: created.id, mail_notification: "only_my_watches" })
      .catch((error: unknown) => error);

    if (server.version === "6.1") {
      expect(RedmineError.is(result, "validation")).toBe(true);
    } else {
      expect(result).toBeUndefined();
    }
  });

  it("users.current is the key's owner: admin sees admin rights, jsmith does not", async () => {
    const asAdmin = await admin.users.current();
    const asJsmith = await jsmith.users.current({ include: ["memberships"] });

    expect(asAdmin).toMatchObject({ login: "admin", admin: true });
    expect(asJsmith).toMatchObject({ login: "jsmith", firstname: "John", lastname: "Smith" });
    expect(asJsmith.admin).not.toBe(true);
    expect(
      asJsmith.memberships.map((m) => [m.project.name, m.roles.map((r) => r.name)]),
    ).toContainEqual(["SDK Test", ["Developer"]]);
  });
});
