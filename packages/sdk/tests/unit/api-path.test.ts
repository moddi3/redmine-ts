import { describe, expect, it } from "vite-plus/test";
import { isApiPath } from "../../src/index.ts";

describe("isApiPath", () => {
  it.each([
    "issues/7.json",
    "/redmine/issues.xml",
    "https://redmine.example.com/redmine/projects/web/wiki/Start.json",
    "issues.json?status_id=open",
    "issues.json#top",
  ])("holds for %s, which ends in a REST format", (url) => {
    expect(isApiPath(url)).toBe(true);
  });

  it.each([
    "my/page",
    "my/page.js",
    "issues/7.JSON",
    "issues/7",
    "attachments/download/3/log.json.txt",
    "issues?format=.json",
    "https://redmine.example.com/",
  ])("fails for %s, where Redmine answers 401 to a valid key", (url) => {
    expect(isApiPath(url)).toBe(false);
  });
});
