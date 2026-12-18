import { ACCESS_MODES, VERSIONS } from "@redmine-ts/sdk";
import type { RedmineVersion } from "@redmine-ts/sdk";
import { describe, expect, test } from "vite-plus/test";
import {
  createRedmineTools,
  noneListed,
  PLUGINS,
  selectedTools,
  TOOL_GROUPS,
} from "../../src/index.ts";
import type { LocalFiles, Plugin, UploadLinks } from "../../src/index.ts";
import { TOOL_NAMES } from "../../src/tool-groups.ts";

const files: LocalFiles = {
  dir: "/srv/files",
  open: () => Promise.reject(new Error("no open expected")),
  save: () => Promise.reject(new Error("no save expected")),
};

const uploadLinks: UploadLinks = { maxBytes: 1024, create: async () => [] };

const SELECTIONS: ReadonlyArray<ReadonlyArray<string>> = [
  ...[...TOOL_NAMES].map((name) => [name]),
  ...[...TOOL_GROUPS.keys()].map((group) => [group]),
  ["attachments_save", "checklists_update"],
  ["attachments_save", "attachments_upload_link"],
  ["checklists_update", "issues_delete"],
  ["attachments_save", "issues_delete", "checklists_update"],
  ["workflow", "issues"],
];

const VERSION_CHOICES: ReadonlyArray<RedmineVersion | undefined> = [undefined, ...VERSIONS];

const PLUGIN_CHOICES: ReadonlyArray<ReadonlyArray<Plugin>> = [[], ...PLUGINS.map((p) => [p])];

describe("noneListed agrees with createRedmineTools", () => {
  test.each(ACCESS_MODES)("for every setting under %s", (access) => {
    const disagreements: Array<string> = [];
    let empty = 0;
    for (const version of VERSION_CHOICES) {
      for (const plugins of PLUGIN_CHOICES) {
        for (const withFiles of [false, true]) {
          for (const withLinks of [false, true]) {
            for (const selection of SELECTIONS) {
              const listed = createRedmineTools(
                {
                  baseUrl: "http://redmine.test",
                  auth: { apiKey: "k" },
                  access,
                  version,
                  fetch: () => Promise.reject(new Error("no request expected")),
                },
                {
                  plugins,
                  tools: selection,
                  ...(withFiles ? { files } : {}),
                  ...(withLinks ? { uploadLinks } : {}),
                },
              ).tools.length;
              const none = noneListed(selectedTools(selection) ?? new Set(), access, version, {
                plugins,
                dir: withFiles ? files.dir : undefined,
                uploadLinks: withLinks ? uploadLinks : undefined,
              });
              if (listed === 0) {
                empty += 1;
              }
              if ((none === undefined) !== listed > 0) {
                disagreements.push(
                  JSON.stringify({
                    version,
                    plugins,
                    withFiles,
                    withLinks,
                    selection,
                    listed,
                    none,
                  }),
                );
              }
            }
          }
        }
      }
    }
    expect(disagreements).toEqual([]);
    expect(empty).toBeGreaterThan(0);
  });
});
