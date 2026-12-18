import { constants, realpathSync } from "node:fs";
import type { FileHandle } from "node:fs/promises";
import { access, lstat, open, readlink, realpath, rm, stat } from "node:fs/promises";
import { isAbsolute, join, parse, relative, resolve, sep } from "node:path";
import type { LocalFiles } from "../tools.ts";
import { invalidInput } from "../workflows/invalid-input.ts";

export interface LocalFilesOptions {
  /** Directories that `open` also reads, by absolute path, and never writes. One that does not exist is skipped. */
  readonly readDirs?: ReadonlyArray<string>;
  /**
   * More such directories, asked for only when an absolute path is outside the files directory and
   * `readDirs`, so the list may change between calls.
   */
  readonly moreReadDirs?: () => Promise<ReadonlyArray<string>>;
}

/** Throws when `dir` does not exist. */
export function localFiles(
  dir: string,
  { readDirs = [], moreReadDirs }: LocalFilesOptions = {},
): LocalFiles {
  const root = realpathSync.native(dir);
  const more = moreReadDirs === undefined ? undefined : async () => existing(await moreReadDirs());
  return {
    dir: root,
    ...(readDirs.length === 0 && more === undefined
      ? {}
      : {
          readDirs: async () => [...(await existing(readDirs)), ...((await more?.()) ?? [])],
        }),
    async open(path) {
      const { inside, target } = isAbsolute(path)
        ? await fileInside([root, ...(await existing(readDirs))], path, more)
        : await fileInside([root], path);
      const { size } = await stat(target);
      await access(target, constants.R_OK).catch((error: unknown) => {
        throw unopenable(path, error);
      });
      return { size, bytes: () => readChecked(inside, path, target, size) };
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

async function existing(dirs: ReadonlyArray<string>): Promise<ReadonlyArray<string>> {
  const found = await Promise.all(dirs.map((dir) => realpath(dir).catch(() => undefined)));
  return [...new Set(found.filter((dir) => dir !== undefined))];
}

async function fileInside(
  roots: ReadonlyArray<string>,
  path: string,
  more?: () => Promise<ReadonlyArray<string>>,
): Promise<{ inside: string; target: string }> {
  const [first = ""] = roots;
  let target: string;
  try {
    target = await realpath(resolve(first, path));
  } catch {
    throw invalidInput(`path "${path}" does not exist in ${where(roots)}`);
  }
  let searched = roots;
  let inside = containing(searched, target);
  if (inside === undefined && more !== undefined) {
    searched = [...new Set([...roots, ...(await more())])];
    inside = containing(searched, target);
  }
  if (inside === undefined) {
    throw invalidInput(`path "${path}" resolves outside ${where(searched)}`);
  }
  if (!(await stat(target)).isFile()) {
    throw invalidInput(`path "${path}" is not a regular file`);
  }
  return { inside, target };
}

function containing(roots: ReadonlyArray<string>, target: string): string | undefined {
  return roots.find((root) => {
    const within = relative(root, target);
    return !(
      within === "" ||
      within === ".." ||
      within.startsWith(`..${sep}`) ||
      isAbsolute(within)
    );
  });
}

function where([first = "", ...rest]: ReadonlyArray<string>): string {
  return rest.length === 0
    ? `the files directory "${first}"`
    : `the files directory "${first}" or the read directories ${rest.map((dir) => `"${dir}"`).join(", ")}`;
}

/**
 * On macOS the open refuses a symlink anywhere on `target`, and on Linux /proc names the opened file.
 * Other systems check the path with separate lookups, which a symlink swapped in between can pass.
 */
async function readChecked(
  root: string,
  path: string,
  target: string,
  size: number,
): Promise<Uint8Array> {
  // Without O_NONBLOCK, opening a FIFO blocks until a writer opens it.
  const flags = constants.O_RDONLY | NO_SYMLINKS | (constants.O_NONBLOCK ?? 0);
  const file = await open(target, flags).catch((error: unknown) => {
    throw ["ELOOP", "ENOENT", "ENOTDIR"].includes(errnoCode(error) ?? "")
      ? changed(path)
      : unopenable(path, error);
  });
  try {
    const opened = await file.stat();
    const again = await fileInside([root], path).catch(() => undefined);
    const now = again?.target === target ? await lstat(target).catch(() => undefined) : undefined;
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

function unopenable(path: string, error: unknown): Error {
  const reason = errnoCode(error) ?? (error instanceof Error ? error.message : String(error));
  return invalidInput(`path "${path}" could not be opened (${reason})`);
}

function changed(path: string): Error {
  return invalidInput(`path "${path}" changed while it was read`);
}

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

const isControl = (code: number): boolean => code < 0x20 || code === 0x7f;

function safeName(filename: string): string | undefined {
  const last = filename.split(/[/\\]/).at(-1) ?? "";
  const clean = Array.from(last, (char) => (isControl(char.charCodeAt(0)) ? "_" : char))
    .join("")
    .trim();
  return clean === "" || clean === "." || clean === ".." ? undefined : clean;
}
