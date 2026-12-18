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

function uploading(files: LocalFiles) {
  let n = 0;
  return createRedmineTools(
    {
      baseUrl: "http://redmine.test",
      auth: { apiKey: KEY },
      fetch: async () => {
        n++;
        return Response.json({ upload: { id: n, token: `${n}.abc` } }, { status: 201 });
      },
    },
    { files },
  );
}

const failingRead = (error: Error): LocalFiles => ({
  dir: "/srv/files",
  open: async () => ({ size: 1, bytes: () => Promise.reject(error) }),
  save: () => Promise.reject(new Error("no save expected")),
});

test("names the index of a file that fails as it is read", async () => {
  const { call } = uploading(
    failingRead(new RedmineError({ kind: "invalid_input", detail: 'path "a.txt" changed' })),
  );
  const result = await call("attachments_upload", { files: [{ path: "a.txt" }] });
  expect(result.content[0]).toEqual({
    type: "text",
    text: 'Invalid input for attachments_upload: files[0]: path "a.txt" changed. Nothing was sent.',
  });
});

test("returns the stored references when a later file fails with an error that is not Redmine's", async () => {
  const { call } = uploading(failingRead(new Error("EIO: i/o error, read")));
  const result = await call("attachments_upload", {
    files: [{ filename: "a.txt", content_text: "a" }, { path: "b.txt" }],
  });
  expect(result.isError).toBe(true);
  expect(result.content[0]).toEqual({
    type: "text",
    text: 'Redmine stored files[0], whose references are in uploads: attach them and do not upload them again. files[1] ("b.txt") failed: EIO: i/o error, read. Call attachments_upload again with files[1] onward.',
  });
  expect(result.content[1]).toEqual({
    type: "text",
    text: JSON.stringify({
      kind: "upload_stopped",
      uploads: [{ token: "1.abc", filename: "a.txt" }],
      failed: { index: 1, error: { message: "EIO: i/o error, read" } },
    }),
  });
});
