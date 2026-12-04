import { VERSIONS } from "@redmine-ts/sdk";
import type { Access, Redmine, RedmineVersion } from "@redmine-ts/sdk";
import type { JsonSchema } from "@redmine-ts/sdk/catalog";
import type { ResultBudget } from "./result-budget.ts";
import type { Lookups } from "./workflow/lookups.ts";
import type { JsonObject } from "./json.ts";

export type Client = Redmine<RedmineVersion>;

export type Tier = "read" | "write" | "delete";

export type Schema = JsonSchema & { readonly default?: unknown };

export interface Annotations {
  readonly readOnlyHint: boolean;
  readonly destructiveHint: boolean;
  readonly idempotentHint: boolean;
  readonly openWorldHint: boolean;
}

/**
 * The one local directory tools may use. Only Node code builds one (`localFiles` from
 * `@redmine-ts/toolkit/node`), so tools without it, such as those of every HTTP server, cannot reach
 * the file system at all.
 */
export interface LocalFiles {
  /** The directory's absolute path with symlinks resolved, as tool descriptions, errors and saved paths name it. */
  readonly dir: string;
  /**
   * A regular file inside the directory, refused with kind invalid_input before anything is read otherwise.
   * `bytes()` refuses the same way when the file changed after `open`, or when it cannot be opened.
   */
  open(path: string): Promise<{ size: number; bytes(): Promise<Uint8Array> }>;
  /** Writes `body` to a new file named after `filename` that never replaces an existing one. */
  save(
    filename: string,
    fallback: string,
    body: ReadableStream<Uint8Array>,
  ): Promise<{ path: string; bytes: number }>;
}

export interface ToolContext {
  readonly access: Access;
  readonly lookups: Lookups;
  readonly files: LocalFiles | undefined;
  readonly budget: ResultBudget;
}

export interface ToolResult {
  readonly structured: JsonObject;
  readonly extra?: ReadonlyArray<ContentBlock>;
}

/** A block of a tool result, as MCP's `ContentBlock` carries text and images. */
export type ContentBlock =
  | { type: "text"; text: string }
  | { type: "image"; data: string; mimeType: string };

/** What `call` returns: the shape of MCP's `CallToolResult`, with `isError` set on a failure. */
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
  readonly title: string;
  readonly description: string;
  readonly inputSchema: Schema;
  readonly listedInputSchema?: Schema;
  readonly outputSchema: Schema;
  readonly annotations: Annotations;
  readonly tier: Tier;
  readonly since: RedmineVersion;
  readonly until: RedmineVersion | null;
  readonly adminOnly?: AdminOnly;
  readonly budgeted?: boolean;
  readonly reusedAsInput?: boolean;
  readonly run: (rm: Client, input: JsonObject, context: ToolContext) => Promise<ToolResult>;
}

const TIERS: Readonly<Record<Access, ReadonlyArray<Tier>>> = {
  full: ["read", "write", "delete"],
  "no-delete": ["read", "write"],
  "read-only": ["read"],
};

/** Whether the access mode `access` lists and runs the tools of tier `tier`. */
export function allows(access: Access, tier: Tier): boolean {
  return TIERS[access].includes(tier);
}

/**
 * Whether `url`, absolute or relative to baseUrl, is in Redmine's REST formats: a lower-case .json or
 * .xml. Redmine answers 401 to a credential it accepts on paths outside them, such as my/page.js and
 * my/page.JSON.
 */
export function isApiPath(url: string): boolean {
  return /\.(?:json|xml)$/.test(new URL(url, "http://redmine.invalid/").pathname);
}

export function isListed(
  tool: ToolSpec,
  access: Access,
  version: RedmineVersion | undefined,
): boolean {
  if (!allows(access, tool.tier)) {
    return false;
  }
  if (version === undefined) {
    return true;
  }
  const at = VERSIONS.indexOf(version);
  return (
    at >= VERSIONS.indexOf(tool.since) &&
    (tool.until === null || at <= VERSIONS.indexOf(tool.until))
  );
}
