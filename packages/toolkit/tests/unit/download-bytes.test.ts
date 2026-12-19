import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assert, describe, expect, onTestFinished, test, vi } from "vite-plus/test";
import { createRedmineTools } from "../../src/index.ts";
import type { RedmineToolsOptions } from "../../src/index.ts";
import { localFiles } from "../../src/node.ts";

/**
 * The SDK asks for a file with an Accept header of its own choosing. These tests send downloads with another
 * one, so they fail if a file's bytes depend on that header.
 */
vi.mock(import("../../../sdk/src/core/wire.ts"), async (importOriginal) => {
  const wire = await importOriginal();
  return {
    ...wire,
    planRequest: (...args: Parameters<typeof wire.planRequest>) => {
      const plan = wire.planRequest(...args);
      return plan.headers.Accept === "*/*"
        ? { ...plan, headers: { ...plan.headers, Accept: "application/octet-stream" } }
        : plan;
    },
  };
});

const CREDENTIAL = "0d1e2a3d4b5e6e7f8a9b0c1d2e3f4a5b6c7d8e9f";
const HIDDEN = "[hidden by @redmine-ts/toolkit]";

/** A PNG signature followed by bytes that are not UTF-8, which a text round trip would change. */
const IMAGE = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0xff, 0xfe, 0x00, 0xc3,
]);
/** JSON laid out by hand, which a parse and stringify would compact. */
const JSON_FILE = new TextEncoder().encode(`{\n  "port": 8080,\n  "token": "${CREDENTIAL}"\n}\n`);

interface StoredFile {
  readonly filename: string;
  readonly content_type: string;
  readonly bytes: Uint8Array;
}

const FILES = new Map<number, StoredFile>([
  [5, { filename: "photo.png", content_type: "image/png", bytes: IMAGE }],
  [6, { filename: "settings.json", content_type: "application/json", bytes: JSON_FILE }],
]);

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function redmine(download: (file: StoredFile) => Response): typeof fetch {
  return async (input) => {
    const { pathname } = new URL(input instanceof Request ? input.url : String(input));
    const [, kind, found] = /^\/attachments\/(?:(download|thumbnail)\/)?(\d+)/.exec(pathname) ?? [];
    const id = Number(found);
    const stored = FILES.get(id);
    if (stored === undefined) {
      return json({ errors: ["Not found"] }, 404);
    }
    if (kind !== undefined) {
      return download(stored);
    }
    const { filename, content_type, bytes } = stored;
    return json({
      attachment: {
        id,
        filename,
        filesize: bytes.byteLength,
        content_type,
        description: "",
        content_url: `http://redmine.test/attachments/download/${id}/${filename}`,
        author: { id: 1, name: "Redmine Admin" },
        created_on: "2026-12-18T10:00:00Z",
      },
    });
  };
}

const stored = ({ bytes, content_type }: StoredFile): Response =>
  new Response(bytes.slice(), { headers: { "content-type": content_type } });

function tools(fetch: typeof globalThis.fetch, options?: RedmineToolsOptions) {
  return createRedmineTools(
    {
      baseUrl: "http://redmine.test",
      auth: { apiKey: CREDENTIAL },
      fetch,
      retry: { attempts: 0, baseMs: 0, maxMs: 0 },
    },
    options,
  );
}

function filesDir() {
  const dir = mkdtempSync(join(tmpdir(), "download-bytes-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  return localFiles(dir);
}

describe("a downloaded file", () => {
  test.each([
    ["an image", 5, IMAGE],
    ["a file that holds the credential", 6, JSON_FILE],
  ])("is saved byte for byte by attachments_save, %s", async (_, id, bytes) => {
    const result = await tools(redmine(stored), { files: filesDir() }).call("attachments_save", {
      attachment_id: id,
    });
    const path = result.structuredContent?.path;
    assert(typeof path === "string", JSON.stringify(result));
    expect(new Uint8Array(readFileSync(path))).toEqual(bytes);
  });

  test("comes byte for byte as the image of attachments_download", async () => {
    const result = await tools(redmine(stored)).call("attachments_download", { attachment_id: 5 });
    expect(result.content).toContainEqual({
      type: "image",
      data: Buffer.from(IMAGE).toString("base64"),
      mimeType: "image/png",
    });
  });

  test("comes byte for byte as the thumbnail of attachments_download", async () => {
    const result = await tools(redmine(stored)).call("attachments_download", {
      attachment_id: 5,
      thumbnail: true,
    });
    expect(result.content).toContainEqual({
      type: "image",
      data: Buffer.from(IMAGE).toString("base64"),
      mimeType: "image/png",
    });
  });

  test("keeps its layout in the text of attachments_download, with the credential hidden", async () => {
    const result = await tools(redmine(stored)).call("attachments_download", { attachment_id: 6 });
    expect(result.structuredContent).toMatchObject({
      content: "text",
      text: `{\n  "port": 8080,\n  "token": "${HIDDEN}"\n}\n`,
    });
  });

  test("keeps its layout in the redmine://attachments resource, with the credential hidden", async () => {
    expect(await tools(redmine(stored)).readText("redmine://attachments/6")).toEqual({
      text: `{\n  "port": 8080,\n  "token": "${HIDDEN}"\n}\n`,
      mimeType: "text/plain",
    });
  });
});

describe("a failed download", () => {
  test.each(["attachments_save", "attachments_download"])(
    "has the credential hidden in the error of %s",
    async (tool) => {
      const echo = () =>
        new Response(`proxy error: X-Redmine-API-Key ${CREDENTIAL}`, {
          status: 502,
          headers: { "content-type": "text/plain" },
        });
      const result = await tools(redmine(echo), { files: filesDir() }).call(tool, {
        attachment_id: 5,
      });
      expect(result.isError).toBe(true);
      expect(JSON.stringify(result)).toContain(HIDDEN);
      expect(JSON.stringify(result)).not.toContain(CREDENTIAL);
    },
  );
});
