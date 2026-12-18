import { RedmineError } from "@redmine-ts/sdk";
import type { Issue } from "@redmine-ts/sdk";
import type { Client, ResourceLink } from "./tools.ts";
import { kindOf } from "./workflow/attachment-kind.ts";
import { invalidInput } from "./workflow/invalid-input.ts";
import { journalMarkdown } from "./workflow/journal-markdown.ts";
import { journalEntry, resolveNames } from "./workflow/journals.ts";
import { NEVER_CLIP } from "./workflow/clip.ts";
import type { Lookups } from "./workflow/lookups.ts";

export interface TextTemplate {
  readonly uriTemplate: string;
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly mimeType: string;
}

/** A template with the pattern its URIs match and how to read the text one names. */
interface TextSource extends TextTemplate {
  readonly pattern: RegExp;
  read(rm: Client, lookups: Lookups, segments: ReadonlyArray<string | undefined>): Promise<string>;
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
      const read =
        version === undefined
          ? await rm.wiki.get(page)
          : await rm.wiki.getVersion({ ...page, version_id: Number(version) });
      return read.text;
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
    read: async (rm, lookups, [issueId, journalId]) => {
      const issue = await rm.issues.get({
        issue_id: Number(issueId),
        include: ["journals", "attachments"],
      });
      const journal = journalOf(issue, Number(journalId));
      const names = await resolveNames(rm, lookups, issue, [journal]);
      return journalMarkdown(issue, journalEntry(issue, journal, names, NEVER_CLIP));
    },
  },
  {
    uriTemplate: "redmine://attachments/{id}",
    name: "attachment_text",
    title: "Redmine attachment text",
    description: "The content of a text attachment, such as a log, as text.",
    mimeType: "text/plain",
    pattern: /^redmine:\/\/attachments\/([1-9]\d*)$/,
    read: async (rm, _, [id]) => {
      const attachment = await rm.attachments.get({ attachment_id: Number(id) });
      if (kindOf(attachment) !== "text") {
        throw invalidInput(
          `attachment ${attachment.id}, ${attachment.filename} (${attachment.content_type ?? "unknown type"}), is not text. attachments_download with attachment_id ${attachment.id} returns an image or the file's metadata`,
        );
      }
      return new TextDecoder().decode(await (await rm.attachments.download(attachment)).bytes());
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

function journalOf(issue: Issue, journalId: number) {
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

export function descriptionUri(issueId: number): string {
  return `redmine://issues/${issueId}/description`;
}

export function notesUri(issueId: number, journalId: number): string {
  return `redmine://issues/${issueId}/journals/${journalId}/notes`;
}

/** The source that serves `uri`, with its segments decoded, or undefined for another URI or a malformed one. */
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

export function textLink(uri: string): ResourceLink {
  const found = sourceOf(uri);
  if (found === undefined) {
    throw new TypeError(`${uri} matches no text template`);
  }
  const { name, title, mimeType } = found.source;
  return { type: "resource_link", uri, name, title, mimeType };
}

/** The whole text a URI of `TEXT_TEMPLATES` names, or undefined for another URI or a malformed one. */
export async function readText(
  rm: Client,
  lookups: Lookups,
  uri: string,
): Promise<{ readonly text: string; readonly mimeType: string } | undefined> {
  const found = sourceOf(uri);
  if (found === undefined) {
    return undefined;
  }
  const { source, segments } = found;
  return { text: await source.read(rm, lookups, segments), mimeType: source.mimeType };
}
