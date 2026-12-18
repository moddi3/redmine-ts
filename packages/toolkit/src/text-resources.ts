import { RedmineError } from "@redmine-ts/sdk";
import type { Attachment, Issue } from "@redmine-ts/sdk";
import type { Redact } from "./api-keys.ts";
import type { Client, ResourceLink, ToolContext } from "./tools.ts";
import { kindOf } from "./workflow/attachment-kind.ts";
import { humanLimit, humanSize, MAX_UPLOAD_BYTES } from "./workflow/file-size.ts";
import { invalidInput } from "./workflow/invalid-input.ts";
import { journalMarkdown } from "./workflow/journal-markdown.ts";
import { journalEntry, labelsOf, resolveNames } from "./workflow/journals.ts";
import type { Journal } from "./workflow/journals.ts";

export interface TextTemplate {
  readonly uriTemplate: string;
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly mimeType: string;
}

type Reading = Pick<ToolContext, "lookups" | "redact" | "unhidden">;

interface TextSource extends TextTemplate {
  readonly pattern: RegExp;
  /** A text whose URI named no version comes back with the URI of the version read. */
  read(
    rm: Client,
    reading: Reading,
    segments: ReadonlyArray<string | undefined>,
  ): Promise<string | { readonly text: string; readonly uri: string }>;
}

const SOURCES: ReadonlyArray<TextSource> = [
  {
    uriTemplate: "redmine://projects/{project_id}/wiki/{title}{?version}",
    name: "wiki_page_text",
    title: "Redmine wiki page text",
    description:
      "The whole text of a wiki page, at version when given. text_range.uri names the version the page tool read.",
    mimeType: "text/plain",
    pattern: /^redmine:\/\/projects\/([^/?]+)\/wiki\/([^/?]+)(?:\?version=([1-9]\d*))?$/,
    read: async (rm, _, [project_id = "", wiki_page_title = "", version]) => {
      const page = { project_id, wiki_page_title };
      if (version !== undefined) {
        return (await rm.wiki.getVersion({ ...page, version_id: Number(version) })).text;
      }
      const read = await rm.wiki.get(page);
      return { text: read.text, uri: wikiUri(project_id, wiki_page_title, read.version) };
    },
  },
  {
    uriTemplate: "redmine://issues/{issue_id}/description",
    name: "issue_description",
    title: "Redmine issue description",
    description: "The whole description of an issue.",
    mimeType: "text/plain",
    pattern: /^redmine:\/\/issues\/([1-9]\d*)\/description$/,
    read: async (rm, _, [id]) => (await rm.issues.get({ issue_id: Number(id) })).description ?? "",
  },
  {
    uriTemplate: "redmine://issues/{issue_id}/journals/{journal_id}/notes",
    name: "journal_notes",
    title: "Redmine journal notes",
    description: "The whole notes of one journal of an issue.",
    mimeType: "text/plain",
    pattern: /^redmine:\/\/issues\/([1-9]\d*)\/journals\/([1-9]\d*)\/notes$/,
    read: async (rm, _, [issueId, journalId]) => {
      const issue = await rm.issues.get({ issue_id: Number(issueId), include: ["journals"] });
      return journalOf(issue, Number(journalId)).notes ?? "";
    },
  },
  {
    uriTemplate: "redmine://issues/{issue_id}/journals/{journal_id}",
    name: "journal",
    title: "Redmine journal",
    description:
      "One journal of an issue as Markdown: its notes and every change, with ids resolved to names and nothing cut.",
    mimeType: "text/markdown",
    pattern: /^redmine:\/\/issues\/([1-9]\d*)\/journals\/([1-9]\d*)$/,
    read: async (rm, { lookups }, [issueId, journalId]) => {
      const issue = await rm.issues.get({
        issue_id: Number(issueId),
        include: ["journals", "attachments"],
      });
      const journal = journalOf(issue, Number(journalId));
      const labels = labelsOf(issue, await resolveNames(rm, lookups, issue, [journal]));
      return journalMarkdown(issue, journalEntry(issue, journal, labels, undefined));
    },
  },
  {
    uriTemplate: "redmine://attachments/{id}",
    name: "attachment_text",
    title: "Redmine attachment text",
    description: `The content of a text attachment, such as a log, as text, up to ${humanLimit(MAX_UPLOAD_BYTES)}.`,
    mimeType: "text/plain",
    pattern: /^redmine:\/\/attachments\/([1-9]\d*)$/,
    read: async (rm, { redact, unhidden }, [id]) => {
      const attachment = await rm.attachments.get({ attachment_id: Number(id) });
      if (kindOf(attachment) !== "text") {
        throw invalidInput(
          `attachment ${attachment.id}, ${attachment.filename} (${attachment.content_type ?? "unknown type"}), is not text. attachments_download with attachment_id ${attachment.id} returns an image or the file's metadata`,
        );
      }
      if (attachment.filesize > MAX_UPLOAD_BYTES) {
        throw tooLargeForText(attachment, attachment.filesize);
      }
      return attachmentText(unhidden, attachment, redact);
    },
  },
];

export const TEXT_TEMPLATES: ReadonlyArray<TextTemplate> = SOURCES.map(
  ({ uriTemplate, name, title, description, mimeType }) => ({
    uriTemplate,
    name,
    title,
    description,
    mimeType,
  }),
);

export function journalOf(issue: Issue, journalId: number): Journal {
  const journal = issue.journals?.find((entry) => entry.id === journalId);
  if (journal === undefined) {
    throw new RedmineError({
      kind: "not_found",
      status: 404,
      hint: `issue ${issue.id} has no journal ${journalId} that this key can read`,
    });
  }
  return journal;
}

export function wikiUri(projectId: string, title: string, version: number): string {
  return `redmine://projects/${encodeURIComponent(projectId)}/wiki/${encodeURIComponent(title)}?version=${version}`;
}

export function attachmentUri(id: number): string {
  return `redmine://attachments/${id}`;
}

function tooLargeForText(attachment: Attachment, size: number) {
  return invalidInput(
    `attachment ${attachment.id}, ${attachment.filename}, is ${humanSize(size)}, over the ${humanLimit(MAX_UPLOAD_BYTES)} limit for reading an attachment as text. attachments_download with attachment_id ${attachment.id} returns the file's metadata`,
  );
}

/** `unhidden` downloads the file as Redmine stores it. This function hides the credential in the whole text, before a cut can split it. */
export async function attachmentText(
  unhidden: Client,
  attachment: Attachment,
  redact: Redact,
): Promise<string> {
  const bytes = await (await unhidden.attachments.download(attachment)).bytes();
  if (bytes.byteLength > MAX_UPLOAD_BYTES) {
    throw tooLargeForText(attachment, bytes.byteLength);
  }
  return redact(new TextDecoder().decode(bytes));
}

export function descriptionUri(issueId: number): string {
  return `redmine://issues/${issueId}/description`;
}

export function notesUri(issueId: number, journalId: number): string {
  return `${journalUri(issueId, journalId)}/notes`;
}

export function journalUri(issueId: number, journalId: number): string {
  return `redmine://issues/${issueId}/journals/${journalId}`;
}

function sourceOf(
  uri: string,
): { source: TextSource; segments: Array<string | undefined> } | undefined {
  for (const source of SOURCES) {
    const match = source.pattern.exec(uri);
    if (match === null) {
      continue;
    }
    try {
      return {
        source,
        segments: match.slice(1).map((segment) => segment && decodeURIComponent(segment)),
      };
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function parseTextUri(
  uri: string,
): { readonly name: string; readonly segments: ReadonlyArray<string | undefined> } | undefined {
  const found = sourceOf(uri);
  return found && { name: found.source.name, segments: found.segments };
}

export function textLink(uri: string): ResourceLink {
  const found = sourceOf(uri);
  if (found === undefined) {
    throw new TypeError(`${uri} matches no text template`);
  }
  const { name, title, mimeType } = found.source;
  return { type: "resource_link", uri, name, title, mimeType };
}

export async function readPinned(
  rm: Client,
  reading: Reading,
  uri: string,
): Promise<{ readonly text: string; readonly mimeType: string; readonly uri: string } | undefined> {
  const found = sourceOf(uri);
  if (found === undefined) {
    return undefined;
  }
  const { source, segments } = found;
  const read = await source.read(rm, reading, segments);
  return typeof read === "string"
    ? { text: read, mimeType: source.mimeType, uri }
    : { ...read, mimeType: source.mimeType };
}

export async function readText(
  rm: Client,
  reading: Reading,
  uri: string,
): Promise<{ readonly text: string; readonly mimeType: string } | undefined> {
  const read = await readPinned(rm, reading, uri);
  return read && { text: read.text, mimeType: read.mimeType };
}
