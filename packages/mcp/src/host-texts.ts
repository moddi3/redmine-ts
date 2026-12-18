import { z } from "zod";
import { noneListedText } from "@redmine-ts/toolkit";
import type { CallToolResult, NoneListed } from "@redmine-ts/toolkit";

export const SERVES_NO_FILES = "Over HTTP the server serves no local files.";

/** The sentences that tell the operator what to set, for each reason of `noneListed` that has one. */
export interface Remedies {
  readonly plugin: string;
  readonly filesDir: string;
}

export const CLI_PLUGINS = "Add it to REDMINE_MCP_PLUGINS or --plugins.";

export function noneListedProblem(reason: NoneListed, remedies: Remedies): string {
  switch (reason.kind) {
    case "plugin":
      return `no tool that is listed without the ${reason.plugin} plugin, which ${reason.tool} needs. ${remedies.plugin}`;
    case "files_dir":
      return `no tool that is listed without a files directory, which ${reason.tool} needs. ${remedies.filesDir}`;
    case "access":
      return noneListedText(reason);
  }
}

/** For each kind of error result that the toolkit words by its options, where redmine-mcp reads them. */
const SETTINGS: ReadonlyMap<string, string> = new Map([
  ["plugin_off", "redmine-mcp reads that option from REDMINE_MCP_PLUGINS or --plugins."],
  ["not_listed", "redmine-mcp reads that option from REDMINE_MCP_TOOLS or --tools."],
  ["unsupported_version", "redmine-mcp reads version from REDMINE_VERSION."],
  [
    "unauthorized",
    "For this server, check REDMINE_API_KEY, or the X-Redmine-API-Key header over HTTP; over OAuth, the sign-in was revoked in Redmine, so sign in again.",
  ],
]);

/** The fields of an error result's JSON that pick a setting. */
const ErrorKind = z.object({
  kind: z.string(),
  outside_api: z.boolean().optional(),
  base_url: z.string().optional(),
});

const MOVED = "redmine-mcp reads baseUrl from REDMINE_URL.";

/** Adds the server's setting to an error result whose JSON has a kind in SETTINGS. */
export function withSettings(result: CallToolResult): CallToolResult {
  const [message, data, ...rest] = result.content;
  if (result.isError !== true || message?.type !== "text" || data?.type !== "text") {
    return result;
  }
  const setting = settingFor(data.text);
  return setting === undefined
    ? result
    : { ...result, content: [{ ...message, text: `${message.text} ${setting}` }, data, ...rest] };
}

/**
 * A 401 on a path outside Redmine's API says nothing about the credentials, and a redirect names
 * baseUrl only when it found another address, so neither gets a setting otherwise.
 */
function settingFor(json: string): string | undefined {
  const error = errorKind(json);
  if (error === undefined || error.outside_api === true) {
    return undefined;
  }
  if (error.kind === "moved") {
    return error.base_url === undefined ? undefined : MOVED;
  }
  return SETTINGS.get(error.kind);
}

function errorKind(json: string): z.infer<typeof ErrorKind> | undefined {
  try {
    const parsed = ErrorKind.safeParse(JSON.parse(json));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}
