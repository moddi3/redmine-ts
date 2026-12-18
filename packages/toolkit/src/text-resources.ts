import { RedmineError } from "@redmine-ts/sdk";
import type { Client, ResourceLink } from "./tools.ts";

export interface TextTemplate {
  readonly uriTemplate: string;
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly mimeType: string;
}

const MIME_TYPE = "text/plain";

const WIKI: TextTemplate = {
  uriTemplate: "redmine://projects/{project_id}/wiki/{title}{?version}",
  name: "wiki_page_text",
  title: "Redmine wiki page text",
  description:
    "The whole text of a wiki page, at version when given. wiki_get links it when the text comes in windows.",
  mimeType: MIME_TYPE,
};

const DESCRIPTION: TextTemplate = {
  uriTemplate: "redmine://issues/{issue_id}/description",
  name: "issue_description",
  title: "Redmine issue description",
  description:
    "The whole description of an issue. issues_get links it when the description comes in windows.",
  mimeType: MIME_TYPE,
};

const NOTES: TextTemplate = {
  uriTemplate: "redmine://issues/{issue_id}/journals/{journal_id}/notes",
  name: "journal_notes",
  title: "Redmine journal notes",
  description:
    "The whole notes of one journal of an issue. issues_get and issue_context link them when the notes come in windows.",
  mimeType: MIME_TYPE,
};

export const TEXT_TEMPLATES: ReadonlyArray<TextTemplate> = [WIKI, DESCRIPTION, NOTES];

function link(template: TextTemplate, uri: string): ResourceLink {
  return {
    type: "resource_link",
    uri,
    name: template.name,
    title: template.title,
    mimeType: template.mimeType,
  };
}

export function wikiLink(projectId: string, title: string, version: number): ResourceLink {
  const path = `${encodeURIComponent(projectId)}/wiki/${encodeURIComponent(title)}`;
  return link(WIKI, `redmine://projects/${path}?version=${version}`);
}

export function descriptionLink(issueId: number): ResourceLink {
  return link(DESCRIPTION, `redmine://issues/${issueId}/description`);
}

export function notesLink(issueId: number, journalId: number): ResourceLink {
  return link(NOTES, `redmine://issues/${issueId}/journals/${journalId}/notes`);
}

const WIKI_URI = /^redmine:\/\/projects\/([^/?]+)\/wiki\/([^/?]+)(?:\?version=([1-9]\d*))?$/;
const DESCRIPTION_URI = /^redmine:\/\/issues\/([1-9]\d*)\/description$/;
const NOTES_URI = /^redmine:\/\/issues\/([1-9]\d*)\/journals\/([1-9]\d*)\/notes$/;

function decoded(segment: string): string | undefined {
  try {
    return decodeURIComponent(segment);
  } catch {
    return undefined;
  }
}

/** The whole text a link of `TEXT_TEMPLATES` names, or undefined for another URI or a malformed one. */
export async function readText(rm: Client, uri: string): Promise<string | undefined> {
  const wiki = WIKI_URI.exec(uri);
  if (wiki !== null) {
    const [, project = "", title = "", version] = wiki;
    const project_id = decoded(project);
    const wiki_page_title = decoded(title);
    if (project_id === undefined || wiki_page_title === undefined) {
      return undefined;
    }
    const page = { project_id, wiki_page_title };
    const read =
      version === undefined
        ? await rm.wiki.get(page)
        : await rm.wiki.getVersion({ ...page, version_id: Number(version) });
    return read.text;
  }
  const description = DESCRIPTION_URI.exec(uri);
  if (description !== null) {
    return (await rm.issues.get({ issue_id: Number(description[1]) })).description ?? "";
  }
  const notes = NOTES_URI.exec(uri);
  if (notes !== null) {
    const issue_id = Number(notes[1]);
    const journalId = Number(notes[2]);
    const issue = await rm.issues.get({ issue_id, include: ["journals"] });
    const journal = issue.journals?.find((entry) => entry.id === journalId);
    if (journal === undefined) {
      throw new RedmineError({
        kind: "not_found",
        status: 404,
        hint: `issue ${issue_id} has no journal ${journalId} that this key can read`,
      });
    }
    return journal.notes ?? "";
  }
  return undefined;
}
