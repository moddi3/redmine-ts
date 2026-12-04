import { constants, realpathSync } from "node:fs";
import type { FileHandle } from "node:fs/promises";
import { lstat, open, readlink, realpath, rm, stat } from "node:fs/promises";
import { isAbsolute, join, parse, relative, resolve, sep } from "node:path";
import { RedmineError } from "@redmine-ts/sdk";
import type { LocalFiles } from "../tools.ts";

/** The files directory `dir` for the `files` option of createRedmineTools. Throws when `dir` does not exist. */
export function localFiles(dir: string): LocalFiles {
  const root = realpathSync.native(dir);
  return {
    dir: root,
    async open(path) {
      const target = await fileInside(root, path);
      const { size } = await stat(target);
      return { size, bytes: () => readChecked(root, path, target, size) };
    },
    async save(filename, fallback, body) {
      const { path, file } = await createUnique(root, filename, fallback);
      let bytes = 0;
      try {
        for await (const chunk of body) {
          await file.write(chunk);
          bytes += chunk.byteLength;
        }
      } catch (error) {
        await file.close();
        await rm(path, { force: true });
        throw error;
      }
      await file.close();
      return { path, bytes };
    },
  };
}

async function fileInside(root: string, path: string): Promise<string> {
  let target: string;
  try {
    target = await realpath(resolve(root, path));
  } catch {
    throw invalidInput(`path "${path}" does not exist in the files directory "${root}"`);
  }
  const inside = relative(root, target);
  if (inside === "" || inside === ".." || inside.startsWith(`..${sep}`) || isAbsolute(inside)) {
    throw invalidInput(`path "${path}" resolves outside the files directory "${root}"`);
  }
  if (!(await stat(target)).isFile()) {
    throw invalidInput(`path "${path}" is not a regular file`);
  }
  return target;
}

/**
 * The path may have changed since `fileInside` checked it, for example into a symlink to a file
 * outside, and a read by path would follow it. On macOS the open refuses a symlink anywhere on
 * `target`, which has none once resolved, and on Linux the handle's own path in /proc settles it.
 * Elsewhere, or on Linux without /proc, a directory on the path that keeps flipping between a
 * directory and a symlink can still pass the separate lookups below, which is why only trusted users
 * should write in the files directory.
 */
async function readChecked(
  root: string,
  path: string,
  target: string,
  size: number,
): Promise<Uint8Array> {
  // O_NONBLOCK keeps a FIFO swapped in from blocking the open; it is refused as not a file below.
  const flags = constants.O_RDONLY | NO_SYMLINKS | (constants.O_NONBLOCK ?? 0);
  const file = await open(target, flags).catch((error: unknown) => {
    const code = errnoCode(error);
    throw ["ELOOP", "ENOENT", "ENOTDIR"].includes(code ?? "")
      ? changed(path)
      : invalidInput(
          `path "${path}" could not be opened (${code ?? (error instanceof Error ? error.message : String(error))})`,
        );
  });
  try {
    const opened = await file.stat();
    const again = await fileInside(root, path).catch(() => undefined);
    const now = again === target ? await lstat(target).catch(() => undefined) : undefined;
    const where = await readlink(`/proc/self/fd/${file.fd}`).catch(() => target);
    if (
      !opened.isFile() ||
      opened.size !== size ||
      now?.dev !== opened.dev ||
      now?.ino !== opened.ino ||
      where !== target
    ) {
      throw changed(path);
    }
    const bytes = new Uint8Array(size);
    let read = 0;
    while (read < size) {
      const { bytesRead } = await file.read(bytes, read, size - read, read);
      if (bytesRead === 0) {
        break;
      }
      read += bytesRead;
    }
    if (read !== size || (await file.stat()).size !== size) {
      throw changed(path);
    }
    return bytes;
  } finally {
    await file.close();
  }
}

/**
 * Darwin's O_NOFOLLOW_ANY, which fs.constants lacks, refuses a symlink anywhere on the path, and it
 * cannot be combined with O_NOFOLLOW. Elsewhere O_NOFOLLOW refuses one in the last segment.
 */
const NO_SYMLINKS = process.platform === "darwin" ? 0x20_00_00_00 : (constants.O_NOFOLLOW ?? 0);

function changed(path: string): Error {
  return invalidInput(`path "${path}" changed while it was read`);
}

/** Opened with O_EXCL, so it never follows or replaces an existing file or symlink. */
async function createUnique(
  root: string,
  filename: string,
  fallback: string,
): Promise<{ path: string; file: FileHandle }> {
  const { name, ext } = parse(safeName(filename) ?? fallback);
  for (let n = 0; ; n++) {
    const path = join(root, n === 0 ? `${name}${ext}` : `${name} (${n})${ext}`);
    try {
      return { path, file: await open(path, "wx") };
    } catch (error) {
      if (errnoCode(error) !== "EEXIST") {
        throw error;
      }
    }
  }
}

function errnoCode(error: unknown): string | undefined {
  return error instanceof Error && "code" in error && typeof error.code === "string"
    ? error.code
    : undefined;
}

function safeName(filename: string): string | undefined {
  const last = filename.split(/[/\\]/).at(-1) ?? "";
  // oxlint-disable-next-line no-control-regex
  const clean = last.replaceAll(/[\u0000-\u001f\u007f]/g, "_").trim();
  return clean === "" || clean === "." || clean === ".." ? undefined : clean;
}

function invalidInput(detail: string): RedmineError {
  return new RedmineError({ kind: "invalid_input", detail });
}
