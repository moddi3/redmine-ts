import { describe, expect, it } from "vite-plus/test";
import { lastJson, texts } from "../connect.ts";
import { callError, sent, serve } from "./harness.ts";

const renamed = (suffix = "", project = "web"): Response =>
  new Response("<html>redirected</html>", {
    status: 302,
    headers: { location: `http://redmine.test/projects/${project}/wiki/Pag%C3%A9_neuve${suffix}` },
  });

describe("a wiki title renamed with a redirect", () => {
  it.each([
    ["wiki_get", "GET /projects/web/wiki/Old.json", {}, ""],
    ["wiki_get_version", "GET /projects/web/wiki/Old/2.json", { version_id: 2 }, "/2"],
    ["wiki_delete", "DELETE /projects/web/wiki/Old.json", {}, ""],
  ])(
    "%s names the page it moved to and sends nothing there",
    async (tool, route, extra, suffix) => {
      const { client, seen } = await serve({ [route]: () => renamed(suffix, "ops") });
      const result = await callError(client, tool, {
        project_id: "web",
        wiki_page_title: "Old",
        ...extra,
      });

      const keep = tool === "wiki_get_version" ? " and the same version_id" : "";
      expect(texts(result)[0]).toBe(
        `This wiki page moved to "Pagé_neuve" in project "ops". Nothing was sent there. Call ${tool} again with project_id "ops" and wiki_page_title "Pagé_neuve"${keep} if that is the page you mean.`,
      );
      expect(lastJson(result)).toMatchObject({
        kind: "moved",
        status: 302,
        location: `http://redmine.test/projects/ops/wiki/Pag%C3%A9_neuve${suffix}`,
        page: { project_id: "ops", wiki_page_title: "Pagé_neuve" },
      });
      expect(sent(seen)).toEqual([route]);
    },
  );

  it("wiki_get_start_page names a wiki_get call that reads the page its start page points at", async () => {
    const route = "GET /projects/web/wiki.json";
    const { client, seen } = await serve({ [route]: () => renamed() });
    const result = await callError(client, "wiki_get_start_page", { project_id: "web" });

    expect(texts(result)[0]).toBe(
      'This wiki page moved to "Pagé_neuve" in project "web". Nothing was sent there. Call wiki_get with project_id "web" and wiki_page_title "Pagé_neuve" if that is the page you mean.',
    );
    expect(lastJson(result)).toMatchObject({
      kind: "moved",
      page: { project_id: "web", wiki_page_title: "Pagé_neuve" },
      message:
        'The wiki page moved to "Pagé_neuve" in project "web" on getWikiStartPage: call wiki.get with that project and title',
    });
    expect(sent(seen)).toEqual([route]);
  });

  it("a wiki delete redirected to a page that is not a wiki page names where it points", async () => {
    const route = "DELETE /projects/web/wiki/Old.json";
    const location = "http://redmine.test/login";
    const { client } = await serve({
      [route]: () => new Response("", { status: 302, headers: { location } }),
    });
    const result = await callError(client, "wiki_delete", {
      project_id: "web",
      wiki_page_title: "Old",
    });

    expect(texts(result)[0]).toBe(
      `Redmine answered 302, a redirect to ${location}, for wiki_delete. Nothing was sent there. The client follows no redirect for a DELETE.`,
    );
  });
});

describe("a redirect to another address", () => {
  it("a read names the address and sends nothing there", async () => {
    const { client, seen } = await serve({
      "GET /issues/1.json": () =>
        new Response("", {
          status: 301,
          headers: { location: "https://canonical.test/redmine/issues/1.json" },
        }),
    });
    const result = await callError(client, "issues_get", { issue_id: 1 });

    expect(texts(result)[0]).toBe(
      "Redmine answered 301, a redirect to https://canonical.test/redmine/issues/1.json, for issues_get. Nothing was sent there. The client follows a redirect only within baseUrl. If that is Redmine's address, use https://canonical.test/redmine/ as baseUrl. redmine-mcp reads baseUrl from REDMINE_URL.",
    );
    expect(lastJson(result)).toMatchObject({
      kind: "moved",
      status: 301,
      hint: "The client follows a redirect only within baseUrl.",
      base_url: "https://canonical.test/redmine/",
    });
    expect(sent(seen)).toEqual(["GET /issues/1.json"]);
  });
});
