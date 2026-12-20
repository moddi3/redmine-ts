import { execFileSync } from "node:child_process";
import {
  appendFileSync,
  chmodSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  symlinkSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import type { open, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vite-plus/test";
import { localFiles } from "../../src/node.ts";

interface Hook {
  run?: () => void;
}

const afterOpen: Hook = {};
const afterRealpath: Hook = {};

vi.mock("node:fs/promises", async (importOriginal) => {
  const real = await importOriginal<{ open: typeof open; realpath: typeof realpath }>();
  return {
    ...real,
    open: async (...args: Parameters<typeof real.open>) => {
      const handle = await real.open(...args);
      afterOpen.run?.();
      return handle;
    },
    realpath: async (...args: Parameters<typeof real.realpath>) => {
      const resolved = await real.realpath(...args);
      afterRealpath.run?.();
      return resolved;
    },
  };
});

describe("reading a file of the files directory", () => {
  let root: string;
  let dir: string;

  beforeEach(() => {
    afterOpen.run = undefined;
    afterRealpath.run = undefined;
    root = mkdtempSync(join(tmpdir(), "redmine-mcp-files-"));
    dir = join(root, "files");
    mkdirSync(join(dir, "logs"), { recursive: true });
    writeFileSync(join(dir, "logs", "app.log"), "line 1\n");
    mkdirSync(join(root, "elsewhere"));
    writeFileSync(join(root, "elsewhere", "app.log"), "secret\n");
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("refuses a handle opened through a symlinked directory that is swapped back before the checks", async () => {
    const file = await localFiles(dir).open("logs/app.log");
    renameSync(join(dir, "logs"), join(root, "logs-moved"));
    symlinkSync(join(root, "elsewhere"), join(dir, "logs"));
    afterOpen.run = () => {
      rmSync(join(dir, "logs"));
      renameSync(join(root, "logs-moved"), join(dir, "logs"));
    };
    await expect(file.bytes()).rejects.toThrow('path "logs/app.log" changed while it was read');
  });

  it("refuses a handle opened through a symlinked directory that the lookups after the open do not see", async () => {
    // Only the open's own check on macOS, or the handle's path in /proc on Linux, can tell: the
    // re-resolved path sees the directory, and lstat then follows the symlink to the same outside file.
    const file = await localFiles(dir).open("logs/app.log");
    const toLink = () => {
      renameSync(join(dir, "logs"), join(root, "logs-moved"));
      symlinkSync(join(root, "elsewhere"), join(dir, "logs"));
    };
    const toDirectory = () => {
      rmSync(join(dir, "logs"));
      renameSync(join(root, "logs-moved"), join(dir, "logs"));
    };
    toLink();
    afterOpen.run = () => {
      afterOpen.run = undefined;
      toDirectory();
      afterRealpath.run = () => {
        afterRealpath.run = undefined;
        toLink();
      };
    };
    await expect(file.bytes()).rejects.toThrow('path "logs/app.log" changed while it was read');
  });

  it("refuses a file that grows after its size was checked", async () => {
    const file = await localFiles(dir).open("logs/app.log");
    expect(file.size).toBe(7);
    appendFileSync(join(dir, "logs", "app.log"), "x".repeat(1024));
    await expect(file.bytes()).rejects.toThrow("changed while it was read");
  });

  it("refuses a FIFO swapped in after the check instead of waiting on it", async () => {
    const file = await localFiles(dir).open("logs/app.log");
    rmSync(join(dir, "logs", "app.log"));
    execFileSync("mkfifo", [join(dir, "logs", "app.log")]);
    await expect(file.bytes()).rejects.toThrow("changed while it was read");
  });

  // Root opens a file of mode 000, so this runs only as another user.
  it.skipIf(process.getuid?.() === 0)(
    "refuses a file it cannot open, naming the error",
    async () => {
      const file = await localFiles(dir).open("logs/app.log");
      chmodSync(join(dir, "logs", "app.log"), 0o000);
      await expect(file.bytes()).rejects.toThrow(
        'path "logs/app.log" could not be opened (EACCES)',
      );
    },
  );

  it("reads the file when nothing changed", async () => {
    const file = await localFiles(dir).open("logs/app.log");
    expect(new TextDecoder().decode(await file.bytes())).toBe("line 1\n");
  });
});

describe("saving into the files directory", () => {
  it("names the file with each C0 control character and DEL replaced, and keeps other characters", async () => {
    const dir = mkdtempSync(join(tmpdir(), "redmine-mcp-files-"));
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
    const body = new Blob(["saved"]).stream();
    const { path } = await localFiles(dir).save(
      "../ \u0000a\u0009b\u001fc\u007fd\u0080é😀.txt\n",
      "fallback.bin",
      body,
    );
    expect(path).toBe(join(realpathSync(dir), "_a_b_c_d\u0080é😀.txt_"));
  });

  it("falls back when the name is only dots or blank", async () => {
    const dir = mkdtempSync(join(tmpdir(), "redmine-mcp-files-"));
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
    const { path } = await localFiles(dir).save(" .. ", "fallback.bin", new Blob(["x"]).stream());
    expect(path).toBe(join(realpathSync(dir), "fallback.bin"));
  });
});
