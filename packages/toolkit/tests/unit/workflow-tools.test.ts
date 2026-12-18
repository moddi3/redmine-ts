import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vite-plus/test";
import { workflowTools } from "../../src/tools/index.ts";

describe("workflowTools", () => {
  const dir = mkdtempSync(join(tmpdir(), "redmine-toolkit-workflow-"));
  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("builds each kind of tool set once, so servers share schema objects and their validators", () => {
    expect(workflowTools("full")).toBe(workflowTools("full"));
    expect(workflowTools("read-only", { dir })).toBe(workflowTools("read-only", { dir }));
    expect(workflowTools("full")[0]).toBe(workflowTools("read-only", { dir })[0]);
  });

  it("keeps the 8 newest kinds of tool set, so many files directories do not pile up", () => {
    const first = workflowTools("no-delete", { dir: "/first" });
    for (let at = 0; at < 7; at++) {
      workflowTools("no-delete", { dir: `/other-${at}` });
    }
    expect(workflowTools("no-delete", { dir: "/first" })).toBe(first);
    workflowTools("no-delete", { dir: "/other-7" });
    expect(workflowTools("no-delete", { dir: "/first" })).not.toBe(first);
  });
});
