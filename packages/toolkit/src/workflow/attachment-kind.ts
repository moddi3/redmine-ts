import type { Attachment } from "@redmine-ts/sdk";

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

export function kindOf(attachment: Attachment): "image" | "text" | "other" {
  if (imageType(attachment) !== undefined) {
    return "image";
  }
  const type = mediaType(attachment.content_type);
  if (type !== undefined && TEXT_TYPES.test(type)) {
    return "text";
  }
  return TEXT_EXTENSIONS.has(extension(attachment.filename)) ? "text" : "other";
}

export function imageType(attachment: Attachment): string | undefined {
  const type = mediaType(attachment.content_type);
  if (type !== undefined) {
    return [...IMAGE_TYPES.values()].find((known) => known === type);
  }
  return IMAGE_TYPES.get(extension(attachment.filename));
}

export function mediaType(contentType: string | null): string | undefined {
  const type = contentType?.split(";")[0]?.trim().toLowerCase();
  return type === "" || type === "application/octet-stream" ? undefined : type;
}

function extension(filename: string): string {
  const dot = filename.lastIndexOf(".");
  return dot < 0 ? "" : filename.slice(dot + 1).toLowerCase();
}
