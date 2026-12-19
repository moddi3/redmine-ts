import type { Uploads } from "../generated/schemas.ts";
import type { CallOptions } from "./config.ts";
import type { Dispatched, Engine } from "./engine.ts";
import { isRedmineError, RedmineError } from "./errors.ts";
import { uploadKey } from "./op.ts";
import type { Op } from "./op.ts";
import { invalidInput, isRecord } from "./util.ts";
import { planRequest } from "./wire.ts";

export type BinarySource = Blob | Uint8Array | ArrayBuffer | ReadableStream<Uint8Array>;

/** What `attachments.upload` returns: an entry for `uploads` on issues, news and wiki pages. */
export interface UploadRef {
  token: string;
  filename: string;
  content_type?: string;
  description?: string;
}

/** A file that a create or update uploads to uploads.json before it sends the record. */
export interface InlineUpload {
  /** A ReadableStream is read once and never retried. */
  file: BinarySource;
  filename: string;
  /** Redmine 7.1 ignores it on the upload. Redmine 6.1 and 7.0 also take it from the entry. */
  content_type?: string;
  /** Kept on the attachment once it is attached. */
  description?: string;
  token?: never;
}

/** One entry of `uploads`: an upload Redmine already holds, by token, or a file the call uploads first. */
export type UploadEntry = (Uploads[number] & { file?: never }) | InlineUpload;

export interface Download {
  filename: string;
  content_type: string | undefined;
  size: number | undefined;
  /** Streamed; consume once. */
  body: ReadableStream<Uint8Array>;
  bytes(): Promise<Uint8Array>;
}

export interface AttachmentFiles {
  /**
   * Step 1 of Redmine's two-step upload: POST uploads.json with an application/octet-stream body
   * (anything else is a 406). Over the size limit is a 422 (kind "validation"). A ReadableStream is
   * sent once and never retried. Redmine 7.1 ignores the client content_type; sending it is harmless.
   */
  upload(
    input: { file: BinarySource; filename: string; content_type?: string; description?: string },
    options?: CallOptions,
  ): Promise<UploadRef>;
  /**
   * GET attachments/download/{id}/{filename} resolved against baseUrl. The absolute `content_url` in
   * attachment JSON is ignored: behind a proxy it can carry a foreign host and leak the credential.
   * Accepts any attachment object as returned by the API.
   */
  download(attachment: { id: number; filename: string }, options?: CallOptions): Promise<Download>;
  thumbnail(attachment: { id: number; size?: number }, options?: CallOptions): Promise<Download>;
}

export interface AttachmentOps {
  upload: Op;
  download: Op<string, { attachment_id: number; filename: string }, Promise<Download>>;
  thumbnail: Op<string, { attachment_id: number; size?: number }, Promise<Download>>;
}

export function createAttachmentFiles(
  engine: Engine,
  { upload, download, thumbnail }: AttachmentOps,
): AttachmentFiles {
  const send = createUploader(engine, upload);
  return {
    upload: send,
    download: ({ id, filename }, options) =>
      engine.call(download, { attachment_id: id, filename }, options),
    thumbnail: ({ id, size }, options) =>
      engine.call(thumbnail, { attachment_id: id, size }, options),
  };
}

class SingleUseStreams {
  readonly #sent = new WeakSet<ReadableStream>();
  readonly #claimed = new WeakSet<ReadableStream>();

  markSent(body: RequestInit["body"]): void {
    if (body instanceof ReadableStream) {
      this.#sent.add(body);
    }
  }

  isTaken(stream: ReadableStream): boolean {
    return this.#sent.has(stream) || this.#claimed.has(stream);
  }

  claim(streams: ReadonlyArray<ReadableStream>): void {
    for (const stream of streams) {
      this.#claimed.add(stream);
    }
  }

  release(streams: ReadonlyArray<ReadableStream>): void {
    for (const stream of streams) {
      this.#claimed.delete(stream);
    }
  }
}

export const singleUseStreams: SingleUseStreams = new SingleUseStreams();

type Uploader = (file: Omit<InlineUpload, "token">, options?: CallOptions) => Promise<UploadRef>;

function createUploader(engine: Engine, upload: Op): Uploader {
  const fileKey = binaryKey(upload);
  return async ({ file, filename, content_type, description }, options) => {
    const created = await engine.call(upload, { [fileKey]: file, filename, content_type }, options);
    if (!isRecord(created) || typeof created.token !== "string") {
      throw new RedmineError(
        { kind: "protocol", reason: "bad_json", hint: "the upload response carries no token" },
        { op: upload.id },
      );
    }
    return refOf(created.token, { filename, content_type, description });
  };
}

function refOf(
  token: string,
  { filename, content_type, description }: Omit<InlineUpload, "file" | "token">,
): UploadRef {
  return {
    token,
    filename,
    ...(content_type === undefined ? {} : { content_type }),
    ...(description === undefined ? {} : { description }),
  };
}

function binaryKey(upload: Op): string {
  if (upload.body?.kind !== "binary") {
    throw new Error(`${upload.id} must have a binary request body`);
  }
  return upload.body.key;
}

export type UploadingCall = (
  op: Op,
  input: unknown,
  options: CallOptions,
  before?: () => Promise<void>,
) => Promise<Awaited<Dispatched>>;

export function createUploadingCall(engine: Engine, upload: Op): UploadingCall {
  const send = createUploader(engine, upload);
  const fileKey = binaryKey(upload);
  const dryRunUpload = ({ file, filename, content_type }: FileEntry): void => {
    planRequest(engine.config.base, upload, { [fileKey]: file, filename, content_type }, {});
  };
  return async (op, input, options, before) => {
    const key = uploadKey(op);
    const list = key === undefined || !isRecord(input) ? undefined : input[key];
    if (key === undefined || !isRecord(input) || !Array.isArray(list)) {
      return engine.dispatch(op, input, options, before);
    }
    const inline = list.some(isInline);
    engine.assertAllowed(op, ...(inline ? [upload] : []));
    uploadIds(list, named(key), op.id);
    if (!inline) {
      return engine.dispatch(op, input, options, before);
    }
    const { entries, streams } = checkEntries(list, key, op.id, dryRunUpload);
    const placeholders = entries.map((e) => (e.file === undefined ? e : refOf("0.0", e)));
    const plan = planRequest(engine.config.base, op, { ...input, [key]: placeholders }, {});
    singleUseStreams.claim(streams);

    const resolved = [...entries];
    try {
      const deleting = await engine.checkDeletion(op, plan, options);
      if (deleting) {
        throw deleting;
      }
      await before?.();
      for (const [at, entry] of entries.entries()) {
        if (entry.file !== undefined) {
          resolved[at] = await send(entry, options);
        }
      }
      return await engine.dispatch(op, { ...input, [key]: resolved }, options);
    } catch (error) {
      throw isRedmineError(error) ? withUploads(error, resolved) : error;
    } finally {
      singleUseStreams.release(streams);
    }
  };
}

function checkEntries(
  list: ReadonlyArray<unknown>,
  key: string,
  op: string,
  dryRunUpload: (entry: FileEntry) => void,
) {
  const streams = new Map<ReadableStream, string>();
  const entries = list.map((entry, at): UploadEntry => {
    const where = `${key}[${at}]`;
    if (!isInline(entry)) {
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- uploadIds checked the entries without a file
      return entry as UploadEntry;
    }
    if (entry.token !== undefined) {
      throw invalidInput(`${where} has both file and token`, op);
    }
    if (typeof entry.filename !== "string" || entry.filename === "") {
      throw invalidInput(`${where}.filename is required with file`, op);
    }
    if (entry.file instanceof ReadableStream) {
      checkStream(entry.file, where, streams, op);
      streams.set(entry.file, where);
    }
    try {
      dryRunUpload(entry);
    } catch (error) {
      if (!RedmineError.is(error, "invalid_input")) {
        throw error;
      }
      throw invalidInput(`${where}: ${error.data.detail}`, op);
    }
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the checks above and the dry run checked each field
    return entry as InlineUpload;
  });
  return { entries, streams: [...streams.keys()] };
}

/**
 * The pattern Redmine's `Attachment.find_by_token` reads a token with. In Ruby, `^` and `$` also match at a
 * line break, so Redmine accepts a token with a trailing newline that this refuses. An upload never returns one.
 */
const TOKEN = /^(\d+)\.([0-9a-f]+)$/;

/** Redmine drops a file whose description is longer than this, counted in code points after `String#strip`. */
const MAX_DESCRIPTION = 255;

type EntryName = (index: number, field?: string) => string;

/**
 * Refuses, with kind `invalid_input`, an `uploads` list that Redmine would not attach in full: an entry
 * without a token, which Redmine skips, a token that `Attachment.find_by_token` cannot read, which it
 * answers with 422, two tokens of one attachment, which it attaches once, and a description over 255
 * characters after `String#strip`, which makes it drop the file and still answer success. `at` names an
 * entry or one of its fields in the error. Returns the attachment id that each token names, and
 * `undefined` for a file entry.
 */
export function checkUploads(
  uploads: ReadonlyArray<unknown>,
  at: EntryName = named("uploads"),
): Array<number | undefined> {
  return uploadIds(uploads, at);
}

function named(key: string): EntryName {
  return (index, field) => `${key}[${index}]${field === undefined ? "" : `.${field}`}`;
}

function uploadIds(
  uploads: ReadonlyArray<unknown>,
  at: EntryName,
  op?: string,
): Array<number | undefined> {
  const seen = new Map<number, number>();
  return uploads.map((entry, index) => {
    const { token, description } = isRecord(entry) ? entry : {};
    let id: number | undefined;
    if (!isInline(entry)) {
      if (
        token === undefined ||
        token === null ||
        (typeof token === "string" && token.trim() === "")
      ) {
        throw invalidInput(
          `${at(index)} has no token, and Redmine attaches nothing for it. An upload returns the reference to pass`,
          op,
        );
      }
      const digits = typeof token === "string" ? TOKEN.exec(token)?.[1] : undefined;
      if (digits === undefined) {
        throw invalidInput(
          `${at(index, "token")} is not a token an upload returns, such as 12.9f86d081884c7d65`,
          op,
        );
      }
      id = Number(digits);
      const first = seen.get(id);
      if (first !== undefined) {
        throw invalidInput(
          `${at(index)} names the file of ${at(first)}, attachment ${id}, and Redmine attaches a file once`,
          op,
        );
      }
      seen.set(id, index);
    }
    const length = typeof description === "string" ? Array.from(stripped(description)).length : 0;
    if (length > MAX_DESCRIPTION) {
      throw invalidInput(
        `${at(index, "description")} is ${length} characters once Redmine strips its ends. Redmine keeps at most ${MAX_DESCRIPTION} and drops a file with a longer one. Shorten it`,
        op,
      );
    }
    return id;
  });
}

/** The text without what Ruby's `String#strip` removes from both ends: NUL, tab, line breaks, \v, \f and space. */
function stripped(text: string): string {
  return text.replaceAll(/^[\0\t\n\v\f\r ]+|[\0\t\n\v\f\r ]+$/g, "");
}

function checkStream(
  stream: ReadableStream,
  where: string,
  earlier: ReadonlyMap<ReadableStream, string>,
  op: string,
): void {
  if (singleUseStreams.isTaken(stream)) {
    throw invalidInput(
      `${where}.file is a ReadableStream that another upload already sent or is sending. A stream is read once, so pass the file again as a new stream, a Blob or bytes`,
      op,
    );
  }
  const twin = earlier.get(stream);
  if (twin !== undefined) {
    throw invalidInput(
      `${where}.file is the same ReadableStream as ${twin}.file, and a stream is read once`,
      op,
    );
  }
  if (stream.locked) {
    throw invalidInput(`${where}.file is a ReadableStream locked to a reader`, op);
  }
}

function withUploads(error: RedmineError, uploads: Array<UploadEntry>): RedmineError {
  return new RedmineError(error.data, {
    ...(error.op === undefined ? {} : { op: error.op }),
    ...(error.request_id === undefined ? {} : { request_id: error.request_id }),
    cause: error.cause,
    uploads,
  });
}

interface FileEntry {
  file: unknown;
  filename?: unknown;
  content_type?: unknown;
  token?: unknown;
}

function isInline(entry: unknown): entry is FileEntry {
  return isRecord(entry) && entry.file !== undefined;
}

export function toDownload(response: Response, filename: string | undefined): Download {
  const length = Number(response.headers.get("content-length") ?? Number.NaN);
  return {
    filename:
      filename ?? dispositionFilename(response.headers.get("content-disposition")) ?? "download",
    content_type: response.headers.get("content-type") ?? undefined,
    size: Number.isFinite(length) ? length : undefined,
    body: response.body ?? new ReadableStream({ start: (controller) => controller.close() }),
    bytes: async () => new Uint8Array(await response.arrayBuffer()),
  };
}

function dispositionFilename(header: string | null): string | undefined {
  const encoded = /filename\*=(?:UTF-8|utf-8)''([^;]+)/.exec(header ?? "")?.[1];
  if (encoded !== undefined) {
    try {
      return decodeURIComponent(encoded);
    } catch {
      return undefined;
    }
  }
  return /filename="?([^";]+)"?/.exec(header ?? "")?.[1];
}
