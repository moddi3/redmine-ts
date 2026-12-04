import {
  ProtocolError,
  ProtocolErrorCode,
  ResourceNotFoundError,
} from "@modelcontextprotocol/server";
import type { ReadResourceResult, ResourceTemplateType } from "@modelcontextprotocol/server";
import { RedmineError } from "@redmine-ts/sdk";
import type { RedmineErrorData } from "@redmine-ts/sdk";
import type { RedmineTools } from "@redmine-ts/toolkit";
import { DEFAULT_JOURNALS } from "../../toolkit/src/workflow/issue-context.ts";

export const ISSUE_TEMPLATE: ResourceTemplateType = {
  uriTemplate: "redmine://issues/{id}",
  name: "issue",
  title: "Redmine issue",
  description: `One issue as Markdown: its fields, description, allowed statuses, relations, subtasks, attachments, watchers and the newest ${DEFAULT_JOURNALS} journals with names resolved. The same data as the issue_context tool.`,
  mimeType: "text/markdown",
};

const ISSUE_URI = /^redmine:\/\/issues\/([1-9]\d*)$/;

export async function readIssue(
  redmine: Pick<RedmineTools, "readIssue">,
  uri: string,
): Promise<ReadResourceResult> {
  const id = ISSUE_URI.exec(uri)?.[1];
  if (id === undefined) {
    throw new ResourceNotFoundError(
      uri,
      `Unknown resource ${uri}: this server serves redmine://issues/<id>, such as redmine://issues/123`,
    );
  }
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
    if (error instanceof RedmineError) {
      throw internalError(error);
    }
    throw error;
  }
}

function internalError<D extends RedmineErrorData>(error: RedmineError<D>): ProtocolError {
  const json = error.toJSON();
  return new ProtocolError(ProtocolErrorCode.InternalError, json.message, json);
}
