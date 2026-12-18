import {
  ProtocolError,
  ProtocolErrorCode,
  ResourceNotFoundError,
} from "@modelcontextprotocol/server";
import type { ReadResourceResult } from "@modelcontextprotocol/server";
import { RedmineError } from "@redmine-ts/sdk";
import type { RedmineErrorData } from "@redmine-ts/sdk";
import { TEXT_TEMPLATES } from "@redmine-ts/toolkit";
import type { RedmineTools } from "@redmine-ts/toolkit";

export async function readResource(
  redmine: Pick<RedmineTools, "readText">,
  uri: string,
): Promise<ReadResourceResult> {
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
    const templates = TEXT_TEMPLATES.map((template) => template.uriTemplate).join(", ");
    throw new ResourceNotFoundError(
      uri,
      `Unknown resource ${uri}: this server serves ${templates}, such as redmine://issues/123`,
    );
  }
  return { contents: [{ uri, ...read }] };
}

function internalError<D extends RedmineErrorData>(error: RedmineError<D>): ProtocolError {
  return new ProtocolError(ProtocolErrorCode.InternalError, error.message, error.toJSON());
}
