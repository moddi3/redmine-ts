import { describe, expect, it } from "vite-plus/test";
import { needingChangeset } from "../../../../scripts/check-changeset.ts";

const PUBLISHED = new Set(["sdk", "toolkit", "mcp"]);

describe("needingChangeset", () => {
  it("names the src files of a published package when no changeset comes with them", () => {
    const changed = [
      "packages/sdk/src/redmine.ts",
      "packages/mcp/src/http.ts",
      "docs/sdk/errors.md",
    ];
    expect(needingChangeset(changed, [], PUBLISHED)).toEqual([
      "packages/sdk/src/redmine.ts",
      "packages/mcp/src/http.ts",
    ]);
  });

  it("passes a src change that adds a changeset", () => {
    const changed = ["packages/sdk/src/redmine.ts", ".changeset/brave-owls-sing.md"];
    expect(needingChangeset(changed, [".changeset/brave-owls-sing.md"], PUBLISHED)).toEqual([]);
  });

  it("passes a change to tests, docs, scripts, or a private package", () => {
    const changed = [
      "packages/sdk/tests/unit/engine.test.ts",
      "packages/toolkit/README.md",
      "docs/releasing.md",
      "scripts/check-docs.ts",
      "packages/evals/src/cli.ts",
    ];
    expect(needingChangeset(changed, [], PUBLISHED)).toEqual([]);
  });

  it("counts neither the changeset README nor an edit to an older changeset as a new one", () => {
    const changed = ["packages/sdk/src/redmine.ts", ".changeset/README.md", ".changeset/old.md"];
    expect(needingChangeset(changed, [".changeset/README.md"], PUBLISHED)).toEqual([
      "packages/sdk/src/redmine.ts",
    ]);
  });
});
