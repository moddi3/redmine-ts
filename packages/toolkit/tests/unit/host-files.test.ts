import { RedmineError } from "@redmine-ts/sdk";
import { expect, test, vi } from "vite-plus/test";
import { createRedmineTools } from "../../src/index.ts";
import type { LocalFiles } from "../../src/index.ts";

const KEY = "SYNTHETIC-KEY-0123456789abcdef0123";
const HIDDEN = "[hidden by @redmine-ts/toolkit]";

async function anotherCopy(): Promise<typeof RedmineError> {
  vi.resetModules();
  const copy = await import("@redmine-ts/sdk");
  return copy.RedmineError;
}

test.each([
  [false, HIDDEN],
  [true, KEY],
])(
  "with dangerouslyRevealApiKeys %s, refuses an upload when the host's files throw a RedmineError of another SDK copy",
  async (reveal, shown) => {
    const Other = await anotherCopy();
    expect(Other).not.toBe(RedmineError);
    const files: LocalFiles = {
      dir: "/srv/files",
      open: (path) =>
        Promise.reject(
          new Other({
            kind: "invalid_input",
            detail: `path "${path}" is not readable with ${KEY}`,
          }),
        ),
      save: () => Promise.reject(new Error("no save expected")),
    };
    const { call } = createRedmineTools(
      {
        baseUrl: "http://redmine.test",
        auth: { apiKey: KEY },
        fetch: () => Promise.reject(new Error("no request expected")),
      },
      { files, dangerouslyRevealApiKeys: reveal },
    );
    const result = await call("attachments_upload", {
      files: [{ filename: "notes.txt", path: "notes.txt" }],
    });
    expect(result).toEqual({
      isError: true,
      content: [
        {
          type: "text",
          text: `Invalid input for attachments_upload: files[0]: path "notes.txt" is not readable with ${shown}. Nothing was sent.`,
        },
        {
          type: "text",
          text: JSON.stringify({
            name: "RedmineError",
            message: `Invalid input: files[0]: path "notes.txt" is not readable with ${shown}`,
            kind: "invalid_input",
            detail: `files[0]: path "notes.txt" is not readable with ${shown}`,
          }),
        },
      ],
    });
  },
);
