import { RedmineError } from "@redmine-ts/sdk";
import type { Attachment } from "@redmine-ts/sdk";
import { catalog } from "@redmine-ts/sdk/catalog";
import { z } from "zod";
import { BY_METHOD, toolName } from "../catalog-tools.ts";
import type { TextFormatting } from "../text-formatting.ts";
import type { Annotations, LocalFiles, ToolSpec } from "../tools.ts";
import { defineTool, ToolError } from "./define.ts";
import { invalidInput } from "./invalid-input.ts";

/** Redmine's default attachment size limit. */
export const MAX_UPLOAD_BYTES: number = 5 * 1024 * 1024;
const MAX_IMAGE_BYTES = 1024 * 1024;
const MAX_TEXT_BYTES = 100 * 1024;

const IMAGE_TYPES: ReadonlyMap<string, string> = new Map([
  ["png", "image/png"],
  ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"],
  ["gif", "image/gif"],
  ["webp", "image/webp"],
]);
const TEXT_TYPES =
  /^(text\/|application\/(json|xml|x-yaml|yaml|csv|x-ndjson)$|application\/.+\+(json|xml)$)/;
const TEXT_EXTENSIONS = new Set(["txt", "log", "md", "json", "xml", "csv", "tsv", "yaml", "yml"]);

const takingUploads = catalog
  .filter((entry) => entry.inlineUploads !== null)
  .map(toolName)
  .toSorted();
const ATTACH_TOOLS = `${takingUploads.slice(0, -1).join(", ")} or ${takingUploads.at(-1)}`;

const UploadRef = z.object({
  token: z.string(),
  filename: z.string(),
  content_type: z.string().optional(),
  description: z.string().optional(),
});

const Metadata = z.object({
  id: z.int(),
  filename: z.string(),
  filesize: z.int(),
  content_type: z.string().nullable(),
  description: z.string().nullable(),
  author: z.string().nullable(),
  created_on: z.string(),
});

const AttachmentId = z
  .int()
  .positive()
  .describe(
    "The attachment id, from issue_context, issues_get, or the attachments that issues_update returns.",
  );

const ESCAPES = "In a filename, write a space as %20, ( as %28 and ) as %29.";

const SHOWING_IMAGES: Readonly<Record<TextFormatting, string>> = {
  common_mark: `To show an image in notes, write ![](shot.png). ${ESCAPES}`,
  textile: `To show an image in notes, write !shot.png!. ${ESCAPES}`,
  none: "Redmine shows notes as plain text, so no syntax shows an image in them.",
};

const SHOWING_IMAGES_IN_EITHER = `To show an image in notes, write ![](shot.png) where Redmine renders CommonMark or !shot.png! where it renders Textile. Copy the syntax that the issue's notes or description use, and use CommonMark when they have no formatting. ${ESCAPES}`;

const MAX_UPLOAD_FILES = 20;

const UPLOAD_LINK_TOOL = "attachments_upload_link";

const FileMeta = {
  content_type: z
    .string()
    .optional()
    .describe("Such as text/plain. Redmine may infer it from the filename instead."),
  description: z.string().optional().describe("Kept on the attachment once it is attached."),
};

export function uploadTool(
  dir: string | undefined,
  textFormatting: TextFormatting | undefined,
  readsMore: boolean,
  links: boolean,
): ToolSpec {
  const sources =
    dir === undefined
      ? "exactly one of content_text (UTF-8 text) or content_base64"
      : "exactly one of content_text (UTF-8 text), content_base64 or path (a file in the server's files directory)";
  return defineTool({
    name: "attachments_upload",
    title: "Upload files",
    description: [
      `Uploads up to ${MAX_UPLOAD_FILES} files to Redmine, the first step of attaching them. Each entry of files gives ${sources}, at most ${humanSize(MAX_UPLOAD_BYTES)}.`,
      ...(links
        ? [`For a file on your machine, ${UPLOAD_LINK_TOOL} sends it without base64.`]
        : []),
      "Returns {uploads}, one reference {token, filename, content_type, description} per file, in order.",
      `Next: pass uploads as the uploads array of ${ATTACH_TOOLS}, such as issues_update {issue_id: 7, notes: "Logs", uploads}.`,
      "If a file fails after others were sent, the error holds their uploads and the failed index.",
      textFormatting === undefined ? SHOWING_IMAGES_IN_EITHER : SHOWING_IMAGES[textFormatting],
      "Redmine keeps an unattached upload until an admin prunes it, so upload only what you attach.",
    ].join(" "),
    input: z.strictObject({
      files: z
        .array(
          z.strictObject({
            filename: z
              .string()
              .min(1)
              .optional()
              .describe(
                dir === undefined
                  ? "The name the attachment gets, such as build.log."
                  : "The name the attachment gets, such as build.log. Defaults to the last segment of path.",
              ),
            ...FileMeta,
            content_text: z.string().optional().describe("The file as UTF-8 text."),
            content_base64: z.string().optional().describe("The file's bytes, base64-encoded."),
            ...(dir === undefined
              ? {}
              : {
                  path: z
                    .string()
                    .min(1)
                    .optional()
                    .describe(
                      readsMore
                        ? `A file in the server's files directory "${dir}", relative to it or absolute, or the absolute path of a file in a directory the server may read from. A refused path lists those directories.`
                        : `A file in the server's files directory "${dir}", relative to it or absolute.`,
                    ),
                }),
          }),
        )
        .min(1)
        .max(MAX_UPLOAD_FILES),
    }),
    output: z.object({ uploads: z.array(UploadRef) }),
    reusedAsInput: true,
    ...BY_METHOD.POST,
    run: async (rm, { files: entries }, { files }) => {
      const prepared: Array<Prepared> = [];
      for (const [index, entry] of entries.entries()) {
        prepared.push(await prepare(entry, files).catch(at(index)));
      }
      const uploads: Array<z.output<typeof UploadRef>> = [];
      for (const [index, { read, ...meta }] of prepared.entries()) {
        try {
          const file = await read().catch(at(index));
          uploads.push(await rm.attachments.upload({ file, ...meta }));
        } catch (error) {
          if (uploads.length === 0) {
            throw error;
          }
          throw stopped(uploads, index, meta.filename, entries.length, error);
        }
      }
      return { structured: { uploads } };
    },
  });
}

export function uploadLinkTool(maxBytes: number): ToolSpec {
  return defineTool({
    name: UPLOAD_LINK_TOOL,
    title: "Get upload links",
    description: [
      `Returns one-time links that send up to ${MAX_UPLOAD_FILES} files from your machine to Redmine, so their bytes never pass through the conversation.`,
      "Send each file in one request: curl -sS --data-binary @<local path> '<url>'.",
      `It answers {token, filename, content_type, description}, the same reference attachments_upload returns: pass it in the uploads array of ${ATTACH_TOOLS}.`,
      `A link works once, takes at most ${humanSize(maxBytes)}, and expires at expires_at. A refused upload answers {error} and needs a new link.`,
      "The upload runs as you. Redmine keeps an unattached upload until an admin prunes it, so upload only what you attach.",
    ].join(" "),
    input: z.strictObject({
      files: z
        .array(
          z.strictObject({
            filename: z.string().min(1).describe("The name the attachment gets, such as shot.png."),
            ...FileMeta,
          }),
        )
        .min(1)
        .max(MAX_UPLOAD_FILES),
    }),
    output: z.object({
      links: z.array(z.object({ filename: z.string(), url: z.string() })),
      expires_at: z.string().describe("When the links stop working, in UTC."),
      max_bytes: z.int().describe("The most bytes one link accepts."),
    }),
    ...BY_METHOD.POST,
    run: async (_rm, { files }, { uploadLinks }) => {
      if (uploadLinks === undefined) {
        throw invalidInput("this server hands out no upload links");
      }
      const created = await Promise.all(
        files.map(async (file) => ({ file, ...(await uploadLinks.create(file)) })),
      ).catch(unmade);
      const expiresAt = Math.min(...created.map((link) => link.expiresAt));
      return {
        structured: {
          links: created.map(({ file, url }) => ({ filename: file.filename, url })),
          expires_at: new Date(expiresAt * 1000).toISOString(),
          max_bytes: uploadLinks.maxBytes,
        },
      };
    },
  });
}

function unmade(error: unknown): never {
  if (RedmineError.is(error)) {
    throw error;
  }
  const reason = error instanceof Error ? error.message : String(error);
  throw new ToolError(`No upload link was made: ${reason}`, { kind: "upload_link_failed" });
}

interface Entry {
  filename?: string | undefined;
  content_type?: string | undefined;
  description?: string | undefined;
  content_text?: string | undefined;
  content_base64?: string | undefined;
  path?: unknown;
}

interface Prepared {
  filename: string;
  content_type?: string;
  description?: string;
  read: () => Promise<Uint8Array>;
}

/** Checks every entry before anything is sent, so a bad path or size fails the whole call. */
async function prepare(entry: Entry, files: LocalFiles | undefined): Promise<Prepared> {
  const { filename, content_type, description, path, ...text } = entry;
  const source = typeof path === "string" ? path : undefined;
  const name = filename ?? source?.split(/[/\\]/).findLast((segment) => segment !== "");
  if (name === undefined) {
    throw invalidInput(
      files === undefined ? "give filename" : "give filename, or a path to take it from",
    );
  }
  const read = await content({ ...text, path: source }, files);
  return {
    filename: name,
    ...(content_type === undefined ? {} : { content_type }),
    ...(description === undefined ? {} : { description }),
    read,
  };
}

function at(index: number): (error: unknown) => never {
  return (error) => {
    throw RedmineError.is(error, "invalid_input")
      ? invalidInput(`files[${index}]: ${error.data.detail}`)
      : error;
  };
}

function stopped(
  uploads: ReadonlyArray<z.output<typeof UploadRef>>,
  index: number,
  filename: string,
  count: number,
  error: unknown,
): ToolError {
  const stored = index === 1 ? "files[0]" : `files[0] to files[${index - 1}]`;
  const message = error instanceof Error ? error.message : String(error);
  return new ToolError(
    [
      `Redmine stored ${stored}, whose references are in uploads: attach them and do not upload them again.`,
      `files[${index}] ("${filename}") failed: ${message}.`,
      index === count - 1 ? "" : "Nothing after it was sent.",
      `Call attachments_upload again with files[${index}] onward.`,
    ]
      .filter(Boolean)
      .join(" "),
    {
      kind: "upload_stopped",
      uploads,
      failed: { index, error: RedmineError.is(error) ? error.toJSON() : { message } },
    },
  );
}

interface Sources {
  content_text?: string | undefined;
  content_base64?: string | undefined;
  path?: string | undefined;
}

async function content(
  input: Sources,
  files: LocalFiles | undefined,
): Promise<() => Promise<Uint8Array>> {
  const given = (["content_text", "content_base64", "path"] as const).flatMap((key) => {
    const value = input[key];
    return value === undefined ? [] : [{ key, value }];
  });
  const [source] = given;
  if (source === undefined || given.length > 1) {
    throw invalidInput(
      `give exactly one of content_text, content_base64${files === undefined ? "" : " or path"}, got ${given.length === 0 ? "none" : given.map(({ key }) => key).join(" and ")}`,
    );
  }
  if (source.key === "path") {
    const file = await filesDir(files).open(source.value);
    tooLarge(file.size);
    return async () => {
      const bytes = await file.bytes();
      tooLarge(bytes.byteLength);
      return bytes;
    };
  }
  let bytes: Uint8Array;
  if (source.key === "content_text") {
    bytes = new TextEncoder().encode(source.value);
  } else {
    const base64 = source.value.replaceAll(/\s+/g, "");
    if (base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) {
      throw invalidInput("content_base64 is not valid base64");
    }
    const binary = atob(base64);
    bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) {
      bytes[index] = binary.charCodeAt(index);
    }
  }
  tooLarge(bytes.byteLength);
  return async () => bytes;
}

function filesDir(files: LocalFiles | undefined): LocalFiles {
  if (files === undefined) {
    throw invalidInput("the server has no files directory");
  }
  return files;
}

function tooLarge(size: number): void {
  if (size > MAX_UPLOAD_BYTES) {
    throw invalidInput(
      `the file is ${humanSize(size)}, over this server's ${humanSize(MAX_UPLOAD_BYTES)} upload limit`,
    );
  }
}

export function downloadTool(files: boolean): ToolSpec {
  const save = files ? " Save it with attachments_save to read it as a local file." : "";
  return defineTool({
    name: "attachments_download",
    title: "Download an attachment",
    description: [
      `Reads an attachment's content. Images (PNG, JPEG, GIF, WebP) up to ${humanSize(MAX_IMAGE_BYTES)} come back as image content, and text files (text/*, JSON, XML, CSV, YAML, logs) up to ${humanSize(MAX_TEXT_BYTES)} as text.`,
      "thumbnail: true returns Redmine's thumbnail of an image instead, which also works for larger images.",
      `Any other or larger file returns its metadata and a note.${save}`,
      'Returns {attachment, content: "image", "text" or "none", text, note}.',
    ].join(" "),
    input: z.strictObject({
      attachment_id: AttachmentId,
      thumbnail: z
        .boolean()
        .default(false)
        .describe("Return the thumbnail of an image attachment."),
      size: z
        .int()
        .min(1)
        .max(800)
        .optional()
        .describe("Thumbnail size in pixels, at most 800. Defaults to the server setting."),
    }),
    output: z.object({
      attachment: Metadata,
      content: z
        .enum(["image", "text", "none"])
        .describe("What the result carries besides the metadata."),
      text: z.string().optional().describe("The file's text, when content is text."),
      note: z.string().optional(),
    }),
    ...BY_METHOD.GET,
    run: async (rm, { attachment_id, thumbnail, size }) => {
      const attachment = await rm.attachments.get({ attachment_id });
      const metadata = metadataOf(attachment);
      const none = (note: string) => ({
        structured: { attachment: metadata, content: "none" as const, note: `${note}${save}` },
      });
      const kind = thumbnail ? "image" : kindOf(attachment);
      if (kind === "other") {
        return none(
          `${attachment.filename} (${attachment.content_type ?? "unknown type"}) is neither an image nor text, so only its metadata is returned.`,
        );
      }
      const cap = kind === "image" ? MAX_IMAGE_BYTES : MAX_TEXT_BYTES;
      const tooLarge = (size: number) =>
        none(
          `${attachment.filename} is ${humanSize(size)}, over the ${humanSize(cap)} limit for inline ${kind === "image" ? "images. thumbnail: true returns a smaller version." : "text."}`,
        );
      if (!thumbnail && attachment.filesize > cap) {
        return tooLarge(attachment.filesize);
      }
      const download = thumbnail
        ? await rm.attachments.thumbnail({
            id: attachment_id,
            ...(size === undefined ? {} : { size }),
          })
        : await rm.attachments.download(attachment);
      const bytes = await download.bytes();
      if (bytes.byteLength > cap) {
        return tooLarge(bytes.byteLength);
      }
      if (kind === "text") {
        return {
          structured: {
            attachment: metadata,
            content: "text" as const,
            text: new TextDecoder().decode(bytes),
          },
        };
      }
      const mimeType =
        (thumbnail ? mediaType(download.content_type ?? null) : imageType(attachment)) ??
        "image/png";
      return {
        structured: {
          attachment: metadata,
          content: "image" as const,
          note: "The image is the next content block.",
        },
        extra: [{ type: "image" as const, data: base64Of(bytes), mimeType }],
      };
    },
  });
}

const SAVE: Annotations = {
  ...BY_METHOD.GET.annotations,
  readOnlyHint: false,
  idempotentHint: false,
};

export const saveTool: ToolSpec = defineTool({
  name: "attachments_save",
  title: "Save an attachment to the files directory",
  description: [
    "Saves an attachment into the server's files directory and returns the absolute path, for files attachments_download does not return inline, such as archives, PDFs or large logs.",
    'A file that exists is never replaced: a taken name gets " (1)", " (2)" and so on.',
    "It only reads from Redmine, so read-only mode lists it too.",
    "Returns {path, bytes, attachment}.",
  ].join(" "),
  input: z.strictObject({ attachment_id: AttachmentId }),
  output: z.object({ path: z.string(), bytes: z.int(), attachment: Metadata }),
  tier: "read",
  annotations: SAVE,
  run: async (rm, { attachment_id }, { files }) => {
    const attachment = await rm.attachments.get({ attachment_id });
    const download = await rm.attachments.download(attachment);
    const { path, bytes } = await filesDir(files).save(
      attachment.filename,
      `attachment-${attachment_id}`,
      download.body,
    );
    return { structured: { path, bytes, attachment: metadataOf(attachment) } };
  },
});

function metadataOf(attachment: Attachment): z.output<typeof Metadata> {
  return {
    id: attachment.id,
    filename: attachment.filename,
    filesize: attachment.filesize,
    content_type: attachment.content_type,
    description: attachment.description,
    author: attachment.author?.name ?? null,
    created_on: attachment.created_on,
  };
}

function kindOf(attachment: Attachment): "image" | "text" | "other" {
  if (imageType(attachment) !== undefined) {
    return "image";
  }
  const type = mediaType(attachment.content_type);
  if (type !== undefined && TEXT_TYPES.test(type)) {
    return "text";
  }
  return TEXT_EXTENSIONS.has(extension(attachment.filename)) ? "text" : "other";
}

function imageType(attachment: Attachment): string | undefined {
  const type = mediaType(attachment.content_type);
  if (type !== undefined) {
    return [...IMAGE_TYPES.values()].find((known) => known === type);
  }
  return IMAGE_TYPES.get(extension(attachment.filename));
}

function mediaType(contentType: string | null): string | undefined {
  const type = contentType?.split(";")[0]?.trim().toLowerCase();
  return type === "" || type === "application/octet-stream" ? undefined : type;
}

function extension(filename: string): string {
  const dot = filename.lastIndexOf(".");
  return dot < 0 ? "" : filename.slice(dot + 1).toLowerCase();
}

/** btoa takes one character per byte; chunks keep the spread under the argument limit. */
function base64Of(bytes: Uint8Array): string {
  let binary = "";
  for (let at = 0; at < bytes.length; at += 0x80_00) {
    binary += String.fromCharCode(...bytes.subarray(at, at + 0x80_00));
  }
  return btoa(binary);
}

function humanSize(size: number): string {
  return size >= 1024 * 1024
    ? `${(size / 1024 / 1024).toFixed(1)} MB`
    : `${Math.ceil(size / 1024)} KB`;
}
