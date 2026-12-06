import { assert, expect, it } from "vite-plus/test";
import { CATALOG } from "../../src/generated/catalog.ts";
import { isRedmineError } from "../../src/core/errors.ts";
import { RedmineError } from "../../src/index.ts";
import { cleanups, clientFor, describeServers, freshProject, unique } from "./helpers.ts";

describeServers("wiki pages and URL encoding", (server) => {
  const admin = clientFor(server);
  const cleanup = cleanups();

  it("a title with unicode and a space survives the path, create answers with the page and update with nothing", async () => {
    const project = await freshProject(admin, cleanup, "wiki");
    const wiki_page_title = unique("Pagé ü");

    const created = await admin.wiki.update({
      project_id: project.id,
      wiki_page_title,
      text: "v1",
    });
    const updated = await admin.wiki.update({
      project_id: project.id,
      wiki_page_title,
      text: "v2",
      comments: "second",
    });

    expect(created).toMatchObject({ text: "v1", version: 1 });
    expect(updated).toBeUndefined();
    const read = await admin.wiki.get({ project_id: project.id, wiki_page_title });
    expect(read).toMatchObject({ text: "v2", version: 2, comments: "second" });
    expect(
      (await admin.wiki.getVersion({ project_id: project.id, wiki_page_title, version_id: 1 }))
        .text,
    ).toBe("v1");
    expect((await admin.wiki.list({ project_id: project.id }).all()).map((p) => p.title)).toContain(
      read.title,
    );
  });

  it("an update against a stale version is a conflict and leaves the page alone", async () => {
    const project = await freshProject(admin, cleanup, "wiki");
    const wiki_page_title = unique("Locked");
    await admin.wiki.update({ project_id: project.id, wiki_page_title, text: "v1" });
    await admin.wiki.update({ project_id: project.id, wiki_page_title, text: "v2" });

    const error = await admin.wiki
      .update({ project_id: project.id, wiki_page_title, text: "stale", version: 1 })
      .catch((conflictError: unknown) => conflictError);

    assert(RedmineError.is(error, "conflict"));
    expect(error.data).toEqual({ kind: "conflict", status: 409 });
    expect((await admin.wiki.get({ project_id: project.id, wiki_page_title })).text).toBe("v2");
  });

  it("deletes a page and a get afterwards is not_found", async () => {
    const project = await freshProject(admin, cleanup, "wiki");
    const wiki_page_title = unique("Doomed");
    await admin.wiki.update({ project_id: project.id, wiki_page_title, text: "bye" });

    await admin.wiki.delete({ project_id: project.id, wiki_page_title });

    const error = await admin.wiki
      .get({ project_id: project.id, wiki_page_title })
      .catch((notFoundError: unknown) => notFoundError);
    expect(RedmineError.is(error, "not_found")).toBe(true);
  });

  it("an old title after a rename with a redirect is moved and names the page, and a delete by it keeps the page", async () => {
    const project = await freshProject(admin, cleanup, "wiki");
    const old = unique("Old");
    await admin.wiki.update({ project_id: project.id, wiki_page_title: old, text: "v1" });
    await admin.wiki.update({
      project_id: project.id,
      wiki_page_title: old,
      text: "v2",
      title: unique("Nouvelle Pagé"),
      redirect_existing_links: "1",
    });
    const [current] = await admin.wiki.list({ project_id: project.id }).all();
    const title = current?.title ?? "";
    const failure = (call: Promise<unknown>) =>
      call.then(
        () => undefined,
        (error: unknown) => (isRedmineError(error) ? error.data : error),
      );
    const at = { project_id: project.id, wiki_page_title: old };
    const page = new URL(
      `projects/${project.identifier}/wiki/${encodeURIComponent(title)}`,
      `${server.baseUrl.replace(/\/$/, "")}/`,
    ).href;

    expect(title).toMatch(/^Nouvelle_Pagé-/);
    expect(await failure(admin.wiki.get(at))).toEqual({
      kind: "moved",
      status: 302,
      location: page,
      page: { project_id: project.identifier, wiki_page_title: title },
    });
    expect(await failure(admin.wiki.getVersion({ ...at, version_id: 1 }))).toEqual({
      kind: "moved",
      status: 302,
      location: `${page}/1`,
      page: { project_id: project.identifier, wiki_page_title: title },
    });
    expect(await failure(admin.wiki.delete(at))).toEqual({
      kind: "moved",
      status: 302,
      location: page,
      page: { project_id: project.identifier, wiki_page_title: title },
    });
    expect((await admin.wiki.get({ project_id: project.id, wiki_page_title: title })).text).toBe(
      "v2",
    );
    const described = (id: string) => CATALOG.find((e) => e.id === id)?.description ?? "";
    for (const id of [
      "getWikiPage",
      "getWikiPageByVersion",
      "deleteWikiPage",
      "getWikiStartPage",
    ]) {
      expect(described(id)).toContain("fails with `moved`");
    }
  });

  it("an old title after a rename to a title with an ideographic space is moved and names the page", async () => {
    const project = await freshProject(admin, cleanup, "wiki");
    const old = unique("Old");
    await admin.wiki.update({ project_id: project.id, wiki_page_title: old, text: "v1" });
    await admin.wiki.update({
      project_id: project.id,
      wiki_page_title: old,
      text: "v2",
      title: unique("会議\u3000議事録"),
      redirect_existing_links: "1",
    });
    const [current] = await admin.wiki.list({ project_id: project.id }).all();
    const title = current?.title ?? "";
    const error = await admin.wiki.get({ project_id: project.id, wiki_page_title: old }).then(
      () => undefined,
      (error_: unknown) => (isRedmineError(error_) ? error_.data : error_),
    );

    expect(title).toMatch(/^会議\u3000議事録-/);
    expect(error).toEqual({
      kind: "moved",
      status: 302,
      location: new URL(
        `projects/${project.identifier}/wiki/${encodeURIComponent(title)}`,
        `${server.baseUrl.replace(/\/$/, "")}/`,
      ).href,
      page: { project_id: project.identifier, wiki_page_title: title },
    });
  });

  it("an old title and a start page after a move to another project's wiki are moved and name the page there, and a delete by it keeps both pages", async () => {
    const login = unique("mover");
    const password = "contract-pass-1";
    const mover = await admin.users.create({
      login,
      firstname: "Mover",
      lastname: login,
      mail: `${login}@example.net`,
      password,
      admin: true,
    });
    cleanup.add(() => admin.users.delete({ user_id: mover.id }));
    const from = await freshProject(admin, cleanup, "from");
    const to = await freshProject(admin, cleanup, "to");
    await admin.wiki.update({
      project_id: from.id,
      wiki_page_title: "Old",
      text: "moved",
      is_start_page: true,
    });
    await admin.wiki.update({ project_id: from.id, wiki_page_title: "New", text: "stays" });
    await admin.wiki.update({ project_id: to.id, wiki_page_title: "Other", text: "to" });
    const session = await signIn(server.baseUrl, login, password);
    const form = await session.page(`projects/${from.identifier}/wiki/Old/rename`);
    const wikiId = new RegExp(`<option[^>]*value="(\\d+)"[^>]*>[^<]*${to.identifier}<`).exec(
      form,
    )?.[1];
    assert(wikiId !== undefined, `${to.identifier} in the wiki select of the rename form`);
    await session.submit(form, `projects/${from.identifier}/wiki/Old/rename`, {
      "wiki_page[title]": "New",
      "wiki_page[redirect_existing_links]": "1",
      "wiki_page[wiki_id]": wikiId,
    });
    const failure = (call: Promise<unknown>) =>
      call.then(
        () => undefined,
        (error: unknown) => (isRedmineError(error) ? error.data : error),
      );
    const there = new URL(
      `projects/${to.identifier}/wiki/New`,
      `${server.baseUrl.replace(/\/$/, "")}/`,
    ).href;
    const page = { project_id: to.identifier, wiki_page_title: "New" };

    for (const project_id of [from.identifier, from.id]) {
      expect(await failure(admin.wiki.get({ project_id, wiki_page_title: "Old" }))).toEqual({
        kind: "moved",
        status: 302,
        location: there,
        page,
      });
    }
    expect(
      await failure(
        admin.wiki.getVersion({ project_id: from.id, wiki_page_title: "Old", version_id: 1 }),
      ),
    ).toEqual({ kind: "moved", status: 302, location: `${there}/1`, page });
    expect(await failure(admin.wiki.getStartPage({ project_id: from.id }))).toEqual({
      kind: "moved",
      status: 302,
      location: there,
      page,
    });
    expect(
      await failure(admin.wiki.delete({ project_id: from.id, wiki_page_title: "Old" })),
    ).toEqual({ kind: "moved", status: 302, location: there, page });
    expect((await admin.wiki.get(page)).text).toBe("moved");
    expect((await admin.wiki.get({ project_id: from.id, wiki_page_title: "New" })).text).toBe(
      "stays",
    );
  });

  it("getStartPage reads the page the wiki starts at, Wiki by default", async () => {
    const project = await freshProject(admin, cleanup, "wiki");
    const text = unique("start");
    await admin.wiki.update({ project_id: project.id, wiki_page_title: "Wiki", text });

    expect(await admin.wiki.getStartPage({ project_id: project.id })).toMatchObject({
      title: "Wiki",
      text,
    });
  });

  it("filter values with reserved URL characters reach the server intact", async () => {
    const project = await freshProject(admin, cleanup, "enc");
    const subject = `a&b +c#d ü ${unique("q")}`;
    const created = await admin.issues.create({ project_id: project.id, subject });
    await admin.issues.create({ project_id: project.id, subject: "plain" });

    const found = await admin.issues
      .list({
        where: { project_id: project.id, status_id: "any", subject: { contains: "&b +c#d ü" } },
      })
      .all();

    expect(found.map((i) => [i.id, i.subject])).toEqual([[created.id, subject]]);
  });
});

/** Redmine moves a wiki page to another project only from its HTML rename form, which accepts no API key. */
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
  const page = async (path: string): Promise<string> => (await send(path)).text();
  async function submit(html: string, path: string, form: Record<string, string>): Promise<void> {
    const token = /<meta name="csrf-token" content="([^"]+)"/.exec(html)?.[1];
    assert(token !== undefined, `csrf-token before POST ${path}`);
    const response = await send(path, { ...form, authenticity_token: token });
    expect(response.status, `POST ${path}`).toBe(302);
  }
  await submit(await page("login"), "login", { username, password });
  return { page, submit };
}
