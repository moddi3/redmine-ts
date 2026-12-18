import { isAtLeastAsStrict, VERSIONS } from "@redmine-ts/sdk";
import type { Access, Redmine, RedmineVersion } from "@redmine-ts/sdk";
import type { CatalogEntry, JsonSchema } from "@redmine-ts/sdk/catalog";
import type { Redact } from "./api-keys.ts";
import type { Plugin } from "./plugins.ts";
import type { ResultBudget } from "./result-budget.ts";
import type { Lookups } from "./workflows/lookups.ts";
import type { JsonObject } from "./json.ts";

export type Client = Redmine<RedmineVersion>;

export type Tier = "read" | "write" | "delete";

export type Method = CatalogEntry["method"];

export interface Write {
  readonly method: Exclude<Method, "GET">;
  readonly op?: string;
}

export type Schema = JsonSchema & { readonly default?: unknown };

export interface Annotations {
  readonly readOnlyHint: boolean;
  readonly destructiveHint: boolean;
  readonly idempotentHint: boolean;
  readonly openWorldHint: boolean;
}

export interface LocalFiles {
  /** Absolute, with its symlinks resolved. */
  readonly dir: string;
  /**
   * Present when `open` also reads absolute paths in other directories, which it never writes.
   * Returns those directories, with their symlinks resolved.
   */
  readonly readDirs?: () => Promise<ReadonlyArray<string>>;
  /**
   * Refuses with kind invalid_input a path that is not a readable regular file inside the directory.
   * `bytes()` refuses the same way a file that changed after `open`.
   */
  open(path: string): Promise<{ size: number; bytes(): Promise<Uint8Array> }>;
  /** Never replaces an existing file. */
  save(
    filename: string,
    fallback: string,
    body: ReadableStream<Uint8Array>,
  ): Promise<{ path: string; bytes: number }>;
}

/** A file that an upload link sends to Redmine, as one entry of `uploads` names it once uploaded. */
export interface UploadLinkFile {
  filename: string;
  content_type?: string;
  description?: string;
}

/**
 * Hands out one-time URLs that stream a file to Redmine's uploads.json with the credentials of the
 * caller who asked for them. The MCP server's HTTP handler builds one for each request.
 */
export interface UploadLinks {
  /** The most bytes one link accepts. */
  readonly maxBytes: number;
  /**
   * One link for each file, in order, or none when it rejects. `expiresAt` is in seconds since the
   * epoch.
   */
  create(
    files: ReadonlyArray<UploadLinkFile>,
  ): Promise<ReadonlyArray<{ filename: string; url: string; expiresAt: number }>>;
}

export interface ToolContext {
  readonly lookups: Lookups;
  readonly redact: Redact;
  /** The credentials that `redact` hides, longest first. */
  readonly credentials: ReadonlyArray<string>;
  /**
   * This client passes a 2xx response unread, so a text that `text_edit` writes back keeps the credential and a
   * downloaded file keeps its bytes. It hides keys in an error response.
   */
  readonly unhidden: Client;
  readonly files: LocalFiles | undefined;
  readonly uploadLinks: UploadLinks | undefined;
  readonly budget: ResultBudget;
}

export interface ToolResult {
  readonly structured: JsonObject;
  readonly extra?: ReadonlyArray<ContentBlock>;
}

export interface ResourceLink {
  type: "resource_link";
  uri: string;
  name: string;
  title: string;
  mimeType: string;
}

export type ContentBlock =
  | { type: "text"; text: string }
  | { type: "image"; data: string; mimeType: string }
  | ResourceLink;

export type CallToolResult = {
  content: Array<ContentBlock>;
  structuredContent?: JsonObject;
  isError?: boolean;
};

export interface AdminOnly {
  readonly withoutAdminKey?: string;
}

export interface ToolSpec {
  readonly name: string;
  readonly group: string;
  readonly title: string;
  readonly description: string;
  readonly inputSchema: Schema;
  readonly listedInputSchema?: Schema;
  readonly outputSchema: Schema;
  readonly annotations: Annotations;
  readonly write?: Write;
  readonly since: RedmineVersion;
  readonly until: RedmineVersion | null;
  readonly adminOnly?: AdminOnly;
  /** Listed and run only when the plugins option names it. */
  readonly plugin?: Plugin;
  readonly budgeted?: boolean;
  /** Can return a `<field>_range`, so a tools setting that lists it also lists text_read. */
  readonly returnsRanges?: true;
  readonly alwaysLoad?: true;
  readonly reusedAsInput?: boolean;
  readonly run: (rm: Client, input: JsonObject, context: ToolContext) => Promise<ToolResult>;
}

const TIERS: Readonly<Record<Method, Tier>> = {
  GET: "read",
  POST: "write",
  PUT: "write",
  PATCH: "write",
  DELETE: "delete",
};

export function tierOf(method: Method): Tier {
  return TIERS[method];
}

export function toolTier(tool: ToolSpec): Tier {
  return tool.write === undefined ? "read" : tierOf(tool.write.method);
}

const STRICTEST_ACCESS_ALLOWING: Readonly<Record<Tier, Access>> = {
  read: "read-only",
  write: "no-delete",
  delete: "full",
};

export function allows(access: Access, tier: Tier): boolean {
  return isAtLeastAsStrict(STRICTEST_ACCESS_ALLOWING[tier], access);
}

/** Redmine answers 401 to a valid key on a path that does not end in a lower-case .json or .xml. */
export function isApiPath(url: string): boolean {
  return /\.(?:json|xml)$/.test(new URL(url, "http://redmine.invalid/").pathname);
}

/** What decides whether a tool is listed. */
export interface Listing {
  readonly access: Access;
  readonly version: RedmineVersion | undefined;
  readonly plugins: ReadonlyArray<Plugin>;
  /** Known only per request, as an OAuth user's admin flag is, so a check at startup leaves it undefined. */
  readonly admin: boolean | undefined;
}

/** The first rule that leaves `tool` out of the listing, or undefined when it is listed. */
export function whyUnlisted(
  tool: ToolSpec,
  { access, version, plugins, admin }: Listing,
): "access" | "plugin" | "admin" | undefined {
  if (!allows(access, toolTier(tool)) || (version !== undefined && !supports(version, tool))) {
    return "access";
  }
  if (tool.plugin !== undefined && !plugins.includes(tool.plugin)) {
    return "plugin";
  }
  if (admin === false && tool.adminOnly !== undefined) {
    return "admin";
  }
  return undefined;
}

function supports(version: RedmineVersion, tool: ToolSpec): boolean {
  const at = VERSIONS.indexOf(version);
  return (
    at >= VERSIONS.indexOf(tool.since) &&
    (tool.until === null || at <= VERSIONS.indexOf(tool.until))
  );
}
