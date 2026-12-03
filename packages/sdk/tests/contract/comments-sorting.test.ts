import { expect, it } from "vite-plus/test";
import { createRedmine } from "../../src/index.ts";
import { clientFor, cleanups, describeServers, freshProject, unique } from "./helpers.ts";

/** Redmine takes news comments only from its HTML form, which accepts no API key, and the API does not send preferences. */
async function signIn(baseUrl: string, username: string, password: string) {
  const cookies = new Map<string, string>();
  async function send(path: string, form?: Record<string, string>): Promise<Response> {
    const response = await fetch(new URL(path, `${baseUrl}/`), {
      method: form === undefined ? "GET" : "POST",
      headers: {
        cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join("; "),
        ...(form === undefined ? {} : { "content-type": "application/x-www-form-urlencoded" }),
      },
      ...(form === undefined ? {} : { body: new URLSearchParams(form) }),
      redirect: "manual",
    });
    for (const line of response.headers.getSetCookie()) {
      const [pair = ""] = line.split(";");
      const at = pair.indexOf("=");
      cookies.set(pair.slice(0, at), pair.slice(at + 1));
    }
    return response;
  }
  async function post(page: string, path: string, form: Record<string, string>): Promise<void> {
    const html = await (await send(page)).text();
    const token = /<meta name="csrf-token" content="([^"]+)"/.exec(html)?.[1];
    expect(token, `csrf-token on ${page}`).toBeDefined();
    const response = await send(path, { ...form, authenticity_token: token! });
    expect(response.status, `POST ${path}`).toBe(302);
  }
  await post("login", "login", { username, password });
  return {
    comment: (news_id: number, comments: string) =>
      post(`news/${news_id}`, `news/${news_id}/comments`, { "comment[comments]": comments }),
    /** The "Display comments" preference as the account page shows it. */
    commentsSorting: async () => {
      const html = await (await send("my/account")).text();
      const select = /<select[^>]*name="pref\[comments_sorting\]"[^>]*>([\s\S]*?)<\/select>/.exec(
        html,
      );
      // With nothing selected, the form shows, and Redmine applies, the first option.
      const options = select?.[1] ?? "";
      const value = (/<option selected="selected" value="(\w+)"/.exec(options) ??
        /<option value="(\w+)"/.exec(options))?.[1];
      expect(value, "the selected comments_sorting on my/account").toBeDefined();
      return value as "asc" | "desc";
    },
  };
}

describeServers("lists for a user who reads comments newest first", (server) => {
  const admin = clientFor(server);
  const cleanup = cleanups();

  it("returns an issue's journals oldest first, and normalize: false keeps Redmine's order", async () => {
    const login = unique("journals");
    const password = "contract-pass-1";
    const reader = await admin.users.create({
      login,
      firstname: "Journals",
      lastname: login,
      mail: `${login}@example.net`,
      password,
      admin: true,
    });
    cleanup.add(() => admin.users.delete({ user_id: reader.id }));
    const { api_key: apiKey } = await admin.users.get({ user_id: reader.id });
    const as = (normalize: boolean) =>
      createRedmine({ baseUrl: server.baseUrl, auth: { apiKey: apiKey! }, normalize });
    const project = await freshProject(admin, cleanup, "journals");
    const issue = await admin.issues.create({ project_id: project.id, subject: login });
    const written = ["Note 1", "Note 2", "Note 3"];
    for (const notes of written) await admin.issues.update({ issue_id: issue.id, notes });
    const read = async (normalize: boolean) => {
      const { journals } = await as(normalize).issues.get({
        issue_id: issue.id,
        include: ["journals"],
      });
      return journals.map((journal) => journal.notes);
    };

    const session = await signIn(server.baseUrl, login, password);
    const before = await session.commentsSorting();
    await as(true).myAccount.update({ pref: { comments_sorting: "desc" } });
    try {
      expect(await session.commentsSorting()).toBe("desc");
      expect(await read(false)).toEqual(written.toReversed());
      expect(await read(true)).toEqual(written);
    } finally {
      await as(true).myAccount.update({ pref: { comments_sorting: before } });
    }
    expect(await session.commentsSorting()).toBe(before);
  });

  it("returns a news item's comments oldest first, and normalize: false keeps Redmine's order", async () => {
    const login = unique("desc");
    const password = "contract-pass-1";
    const reader = await admin.users.create({
      login,
      firstname: "Desc",
      lastname: login,
      mail: `${login}@example.net`,
      password,
      admin: true,
      pref: { comments_sorting: "desc" },
    });
    cleanup.add(() => admin.users.delete({ user_id: reader.id }));
    const { api_key: apiKey } = await admin.users.get({ user_id: reader.id });
    const project = await freshProject(admin, cleanup, "news");
    await admin.news.create({ project_id: project.id, title: login, description: "Comment order" });
    const [news] = await admin.news.listByProject({ project_id: project.id }).all();
    const session = await signIn(server.baseUrl, login, password);
    const written = ["Comment 1", "Comment 2", "Comment 3"];
    for (const text of written) await session.comment(news!.id, text);

    const read = async (normalize: boolean) => {
      const rm = createRedmine({ baseUrl: server.baseUrl, auth: { apiKey: apiKey! }, normalize });
      const { comments } = await rm.news.get({ news_id: news!.id, include: ["comments"] });
      return comments?.map((comment) => comment.content);
    };
    expect(await read(false)).toEqual(written.toReversed());
    expect(await read(true)).toEqual(written);
  });
});
