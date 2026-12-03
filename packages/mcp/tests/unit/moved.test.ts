import { describe, expect, it } from "vite-plus/test";
import { lastJson, texts } from "../connect.ts";
import { callError, sent, serve } from "./harness.ts";

const renamed = (suffix = ""): Response =>
  new Response("<html>redirected</html>", {
    status: 302,
    headers: { location: `http://redmine.test/projects/web/wiki/Pag%C3%A9_neuve${suffix}` },
  });

describe("a wiki title renamed with a redirect", () => {
  it.each([
    ["wiki_get", "GET /projects/web/wiki/Old.json", {}, ""],
    ["wiki_get_version", "GET /projects/web/wiki/Old/2.json", { version_id: 2 }, "/2"],
    ["wiki_delete", "DELETE /projects/web/wiki/Old.json", {}, ""],
  ])("%s names the current title and sends nothing to it", async (tool, route, extra, suffix) => {
    const { client, seen } = await serve({ [route]: () => renamed(suffix) });
    const result = await callError(client, tool, {
      project_id: "web",
      wiki_page_title: "Old",
      ...extra,
    });

    expect(texts(result)[0]).toBe(
      `This wiki page was renamed, and its current title is "Pagé_neuve". Nothing was sent to that title. Call ${tool} again with wiki_page_title "Pagé_neuve" if that is the page you mean.`,
    );
    expect(lastJson(result)).toMatchObject({
      kind: "moved",
      status: 302,
      location: `http://redmine.test/projects/web/wiki/Pag%C3%A9_neuve${suffix}`,
      title: "Pagé_neuve",
    });
    expect(sent(seen)).toEqual([route]);
  });
});
