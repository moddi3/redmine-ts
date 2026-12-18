import {
  ProtocolError,
  ProtocolErrorCode,
  ResourceNotFoundError,
} from "@modelcontextprotocol/server";
import type { ReadResourceResult, ResourceTemplateType } from "@modelcontextprotocol/server";
import { RedmineError } from "@redmine-ts/sdk";
import type { RedmineErrorData } from "@redmine-ts/sdk";
import { DEFAULT_JOURNALS, TEXT_TEMPLATES } from "@redmine-ts/toolkit";
import type { RedmineTools } from "@redmine-ts/toolkit";

export const ISSUE_TEMPLATE: ResourceTemplateType = {
  uriTemplate: "redmine://issues/{id}",
  name: "issue",
  title: "Redmine issue",
  description: `One issue as Markdown: its fields, description, allowed statuses, relations, subtasks, attachments, watchers and the newest ${DEFAULT_JOURNALS} journals with names resolved. The same data as the issue_context tool.`,
  mimeType: "text/markdown",
};

export const RESOURCE_TEMPLATES: ReadonlyArray<ResourceTemplateType> = [
  ISSUE_TEMPLATE,
  ...TEXT_TEMPLATES,
];

const ISSUE_URI = /^redmine:\/\/issues\/([1-9]\d*)$/;

export async function readResource(
  redmine: Pick<RedmineTools, "readIssue" | "readText">,
  uri: string,
): Promise<ReadResourceResult> {
  const id = ISSUE_URI.exec(uri)?.[1];
  if (id !== undefined) {
    return readIssue(redmine, uri, id);
  }
  let read: Awaited<ReturnType<RedmineTools["readText"]>>;
  try {
    read = await redmine.readText(uri);
  } catch (error) {
    if (RedmineError.is(error, "not_found") || RedmineError.is(error, "forbidden")) {
      throw new ResourceNotFoundError(uri, `${uri} does not exist or this API key cannot see it`);
    }
    if (RedmineError.is(error, "invalid_input")) {
      throw new ProtocolError(ProtocolErrorCode.InvalidParams, error.message, error.toJSON());
    }
    if (RedmineError.is(error)) {
      throw internalError(error);
    }
    throw error;
  }
  if (read === undefined) {
    const templates = RESOURCE_TEMPLATES.map((template) => template.uriTemplate).join(", ");
    throw new ResourceNotFoundError(
      uri,
      `Unknown resource ${uri}: this server serves ${templates}, such as redmine://issues/123`,
    );
  }
  return { contents: [{ uri, ...read }] };
}

async function readIssue(
  redmine: Pick<RedmineTools, "readIssue">,
  uri: string,
  id: string,
): Promise<ReadResourceResult> {
  try {
    const text = await redmine.readIssue(Number(id));
    return { contents: [{ uri, mimeType: "text/markdown", text }] };
  } catch (error) {
    if (RedmineError.is(error, "not_found") || RedmineError.is(error, "forbidden")) {
      throw new ResourceNotFoundError(
        uri,
        `Issue ${id} does not exist or this API key cannot see it`,
      );
    }
    if (RedmineError.is(error)) {
      throw internalError(error);
    }
    throw error;
  }
}

function internalError<D extends RedmineErrorData>(error: RedmineError<D>): ProtocolError {
  return new ProtocolError(ProtocolErrorCode.InternalError, error.message, error.toJSON());
}
