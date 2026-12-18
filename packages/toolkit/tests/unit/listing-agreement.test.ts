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

interface Setting {
  readonly access: (typeof ACCESS_MODES)[number];
  readonly version: RedmineVersion | undefined;
  readonly plugins: ReadonlyArray<Plugin>;
  readonly withFiles: boolean;
  readonly withLinks: boolean;
  readonly selection: ReadonlyArray<string>;
}

function listedCount({
  access,
  version,
  plugins,
  withFiles,
  withLinks,
  selection,
}: Setting): number {
  return createRedmineTools(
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
}

function whyNone(setting: Setting): ReturnType<typeof noneListed> {
  const { access, version, plugins, withFiles, withLinks, selection } = setting;
  return noneListed(selectedTools(selection) ?? new Set(), access, version, {
    plugins,
    dir: withFiles ? files.dir : undefined,
    uploadLinks: withLinks ? uploadLinks : undefined,
  });
}

function settings(access: Setting["access"]): Array<Setting> {
  return VERSION_CHOICES.flatMap((version) =>
    PLUGIN_CHOICES.flatMap((plugins) =>
      [false, true].flatMap((withFiles) =>
        [false, true].flatMap((withLinks) =>
          SELECTIONS.map((selection) => ({
            access,
            version,
            plugins,
            withFiles,
            withLinks,
            selection,
          })),
        ),
      ),
    ),
  );
}

describe("noneListed agrees with createRedmineTools", () => {
  test.each(ACCESS_MODES)("for every setting under %s", (access) => {
    const all = settings(access);
    const disagreements = all.flatMap((setting) => {
      const listed = listedCount(setting);
      const none = whyNone(setting);
      return (none === undefined) === listed > 0
        ? []
        : [JSON.stringify({ ...setting, listed, none })];
    });
    expect(disagreements).toEqual([]);
    expect(all.some((setting) => listedCount(setting) === 0)).toBe(true);
  });

  test.each(ACCESS_MODES)("names the setting that would list a tool under %s", (access) => {
    const wrong = settings(access).flatMap((setting) => {
      const none = whyNone(setting);
      if (none === undefined) {
        return [];
      }
      const lists =
        none.kind === "files_dir"
          ? listedCount({ ...setting, withFiles: true }) > 0
          : none.kind === "upload_links"
            ? listedCount({ ...setting, withLinks: true }) > 0
            : none.kind === "plugin"
              ? listedCount({ ...setting, plugins: PLUGINS }) > 0
              : listedCount({ ...setting, withFiles: true, withLinks: true, plugins: PLUGINS }) ===
                0;
      return lists ? [] : [JSON.stringify({ ...setting, none })];
    });
    expect(wrong).toEqual([]);
  });
});
