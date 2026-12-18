import { z } from "zod";
import { noneListedText } from "@redmine-ts/toolkit";
import type { CallToolResult, NoneListed } from "@redmine-ts/toolkit";

export const SERVES_NO_FILES = "Over HTTP the server serves no local files.";

export const CLI_PLUGINS = "Add it to REDMINE_MCP_PLUGINS or --plugins.";

export const HTTP_UPLOAD_LINKS =
  "Set REDMINE_MCP_PUBLIC_URL to an https URL, or an http URL on localhost.";

export const STDIO_UPLOAD_LINKS: string = `Over stdio the server hands out no upload links. Serve over --http instead. ${HTTP_UPLOAD_LINKS}`;

export function noneListedProblem(
  reason: NoneListed,
  remedies: { readonly plugin: string; readonly filesDir: string; readonly uploadLinks: string },
): string {
  switch (reason.kind) {
    case "plugin":
      return `no tool that is listed without the ${reason.plugin} plugin, which ${reason.tool} needs. ${remedies.plugin}`;
    case "files_dir":
      return `no tool that is listed without a files directory, which ${reason.tool} needs. ${remedies.filesDir}`;
    case "upload_links":
      return `no tool that is listed without upload links, which ${reason.tool} needs. ${remedies.uploadLinks}`;
    case "access":
      return noneListedText(reason);
  }
}

const SETTINGS: ReadonlyMap<string, string> = new Map([
  ["plugin_off", "redmine-mcp reads that option from REDMINE_MCP_PLUGINS or --plugins."],
  ["not_listed", "redmine-mcp reads that option from REDMINE_MCP_TOOLS or --tools."],
  ["unsupported_version", "redmine-mcp reads version from REDMINE_VERSION."],
  ["moved", "redmine-mcp reads baseUrl from REDMINE_URL."],
  [
    "unauthorized",
    "For this server, check REDMINE_API_KEY, or the X-Redmine-API-Key header over HTTP; over OAuth, the sign-in was revoked in Redmine, so sign in again.",
  ],
]);

const ErrorData = z.object({
  kind: z.string(),
  outside_api: z.boolean().optional(),
  base_url: z.string().optional(),
});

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

function settingFor(json: string): string | undefined {
  const parsed = ErrorData.safeParse(JSON.parse(json));
  if (!parsed.success) {
    return undefined;
  }
  const { kind, outside_api, base_url } = parsed.data;
  // Redmine answers 401 outside its API even to valid credentials. A redirect without base_url
  // found no other Redmine address, so REDMINE_URL would not fix it.
  if (outside_api === true || (kind === "moved" && base_url === undefined)) {
    return undefined;
  }
  return SETTINGS.get(kind);
}
