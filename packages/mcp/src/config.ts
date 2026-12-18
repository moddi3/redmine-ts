import { statSync } from "node:fs";
import { isIPv4, isIPv6 } from "node:net";
import { delimiter, resolve } from "node:path";
import { parseArgs } from "node:util";
import { localhostAllowedHostnames } from "@modelcontextprotocol/server";
import { ACCESS_MODES, parseRedmineVersion, RedmineError } from "@redmine-ts/sdk";
import type { Access, RedmineConfig } from "@redmine-ts/sdk";
import { z } from "zod";
import { API_KEY_HEADER, isOrigin, publicUrlProblem } from "./http.ts";
import type { RedmineMcpHandlerOptions } from "./http.ts";
import { isStrongSecret, MIN_SECRET_LENGTH, SECRET_RULE } from "./oauth/seal.ts";
import type { RedmineOAuthOptions } from "./oauth/server.ts";
import { memoryGrantStore } from "./oauth/store.ts";
import { publicFetch } from "./public-fetch.ts";
import {
  DEFAULT_UPLOAD_LINK_SECONDS,
  hostsUploadLinks,
  MAX_UPLOAD_LINK_SECONDS,
  servedUploadLinks,
} from "./upload-links.ts";
import { hasControlCharacter } from "./redmine-key.ts";
import {
  CLI_PLUGINS,
  HTTP_UPLOAD_LINKS,
  noneListedProblem,
  SERVES_NO_FILES,
  STDIO_UPLOAD_LINKS,
} from "./host-texts.ts";
import {
  DEFAULT_RESULT_BYTES,
  MAX_RESULT_BYTES,
  MAX_UPLOAD_BYTES,
  MIN_RESULT_BYTES,
  noneListed,
  PLUGINS,
  selectTools,
  TEXT_FORMATTINGS,
  TOOL_GROUPS,
} from "@redmine-ts/toolkit";
import type { Plugin, TextFormatting, WorkflowSettings } from "@redmine-ts/toolkit";
import { strictest } from "./access.ts";

export type CliCommand =
  | {
      kind: "serve";
      config: RedmineConfig;
      filesDir?: string;
      readDirs?: ReadonlyArray<string>;
      readRoots?: boolean;
      dangerouslyRevealApiKeys?: boolean;
      maxResultBytes?: number;
      tools?: ReadonlyArray<string>;
      textFormatting?: TextFormatting;
      plugins?: ReadonlyArray<Plugin>;
    }
  | {
      kind: "http";
      host: string;
      port: number;
      options: RedmineMcpHandlerOptions;
      warnings: ReadonlyArray<string>;
    }
  | { kind: "help" }
  | { kind: "error"; message: string };

const DEFAULT_PORT = 3737;

export const USAGE: string = `Usage: redmine-mcp [--read-only] [--no-delete] [--tools <names>]
                   [--plugins <names>] [--dangerously-reveal-api-keys]
       redmine-mcp --http [--port <n>] [--host <addr>] [--allow-origin <hostname|origin>]...
                          [--allow-host <hostname>]... [--api-key-login]
                          [--allow-client <hostname>]...

Serves the Redmine REST API as MCP tools over stdio, or over Streamable HTTP at /mcp
or at the path of REDMINE_MCP_PUBLIC_URL.

Environment:
  REDMINE_URL          Base URL of the Redmine instance, subpath included
  REDMINE_API_KEY      API key of the Redmine user the tools act as. Not read over
                       HTTP, where each request sends its own in X-Redmine-API-Key
  REDMINE_VERSION      Optional: 6.1 or 7.0, hides tools the server lacks
  REDMINE_MCP_ACCESS   Optional: full (default), no-delete or read-only
  REDMINE_MCP_FILES_DIR
                       Optional: a directory attachments_upload reads paths from
                       and attachments_save writes to; without it no tool touches
                       local files. Not read over HTTP
  REDMINE_MCP_READ_DIRS
                       Optional: more directories attachments_upload reads absolute
                       paths from, never writes, separated by ${delimiter}. Needs
                       REDMINE_MCP_FILES_DIR. Not read over HTTP
  REDMINE_MCP_READ_ROOTS
                       Optional: true lets attachments_upload read absolute paths
                       in the client's MCP roots too, such as the project the agent
                       works in. Needs REDMINE_MCP_FILES_DIR. Not read over HTTP
  REDMINE_MCP_MAX_RESULT_BYTES
                       Optional: bytes of JSON at which list tools, issue_context,
                       reference_data, issues_get journals and raw_request stop
                       filling a result, default ${DEFAULT_RESULT_BYTES}, from ${MIN_RESULT_BYTES} to ${MAX_RESULT_BYTES}
  REDMINE_MCP_TOOLS    Optional: comma-separated groups and tools to list, such as
                       workflow,issues,time_entries; default every tool. Groups:
${wrap([...TOOL_GROUPS.keys()].join(", "), 23)}
  REDMINE_MCP_TEXT_FORMATTING
                       Optional: common_mark, textile or none, Redmine's Text
                       formatting setting; the tools then name only its syntax
  REDMINE_MCP_PLUGINS  Optional: comma-separated Redmine plugins to add tools for:
                       ${PLUGINS.join(", ")}. checklists lists checklists_update
                       and adds the checklist to issue_context. Default none

Environment for OAuth over HTTP:
  REDMINE_MCP_PUBLIC_URL
                       The URL clients reach the MCP endpoint at, such as
                       https://mcp.example.com/mcp. The server then serves its path,
                       and the OAuth paths under it, instead of /mcp
  REDMINE_MCP_AUTH_SECRET
                       Turns OAuth sign-in on: ${MIN_SECRET_LENGTH} or more random characters that
                       seal codes and tokens, from openssl rand -base64 32, never a
                       passphrase
  REDMINE_MCP_AUTH_PREVIOUS_SECRET
                       Optional: the secret before the last change, still accepted
  REDMINE_OAUTH_CLIENT_ID, REDMINE_OAUTH_CLIENT_SECRET
                       The Redmine OAuth application people sign in through
  REDMINE_PUBLIC_URL   Optional: Redmine's URL as browsers reach it, when REDMINE_URL
                       is an internal one; default REDMINE_URL

Environment for upload links over HTTP, listed when REDMINE_MCP_PUBLIC_URL is https
or on localhost:
  REDMINE_MCP_UPLOAD_LINK_MAX_BYTES
                       Optional: the most bytes one link of attachments_upload_link
                       accepts, default ${MAX_UPLOAD_BYTES}
  REDMINE_MCP_UPLOAD_LINK_SECONDS
                       Optional: how long a link works, from 1 to ${MAX_UPLOAD_LINK_SECONDS}, default ${DEFAULT_UPLOAD_LINK_SECONDS}

Flags:
  --read-only          List and send only reads
  --no-delete          Hide and refuse deletes
  --tools <names>      Same as REDMINE_MCP_TOOLS. With both, only the tools in both
                       are listed
  --plugins <names>    Same as REDMINE_MCP_PLUGINS. With both, the plugins of
                       both are on
  --dangerously-reveal-api-keys
                       Return API keys as Redmine sends them. Without it, each
                       api_key value, and REDMINE_API_KEY in JSON string values
                       and in text that is not JSON, reads
                       [hidden by @redmine-ts/toolkit]. Not accepted with --http
  --http               Serve Streamable HTTP instead of stdio
  --port <n>           HTTP port, default ${DEFAULT_PORT}; 0 picks a free one
  --host <addr>        Address to listen on, default 127.0.0.1
  --allow-origin <hostname|origin>
                       Accept browser requests from this hostname (any scheme and
                       port) or exact origin, such as https://app.example.com, and
                       send them CORS headers. Repeatable. Without it, any request
                       with an Origin gets 403
  --allow-host <hostname>
                       Accept this hostname in the Host header too, as a proxy that
                       keeps the client's Host sends it. Repeatable. On an address
                       other than loopback, it turns the Host check on
  --api-key-login      OAuth without a Redmine application: the consent page asks
                       for the person's API key
  --allow-client <hostname>
                       Admit only OAuth clients on this host, such as claude.ai.
                       Repeatable. Default: any client
  --help               Show this help

When several access settings are given, the strictest wins.`;

function wrap(text: string, indent: number): string {
  const lines: Array<string> = [];
  for (const word of text.split(" ")) {
    const last = lines.at(-1);
    if (last !== undefined && indent + last.length + word.length < 80) {
      lines[lines.length - 1] = `${last} ${word}`;
    } else {
      lines.push(word);
    }
  }
  return lines.map((line) => `${" ".repeat(indent)}${line}`).join("\n");
}

const blankToUndefined = <T>(value: T): T | undefined =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

const toolList = z.preprocess(
  blankToUndefined,
  z
    .string()
    .optional()
    .transform((raw, ctx) => {
      if (raw === undefined) {
        return undefined;
      }
      const selection = selectTools(
        raw
          .split(",")
          .map((name) => name.trim())
          .filter((name) => name !== ""),
      );
      if ("problem" in selection) {
        ctx.addIssue({ code: "custom", message: selection.problem });
        return z.NEVER;
      }
      return selection.tools;
    }),
);

const pluginList = z.preprocess(
  blankToUndefined,
  z
    .string()
    .optional()
    .transform((raw, ctx) => {
      if (raw === undefined) {
        return undefined;
      }
      const names = raw
        .split(",")
        .map((name) => name.trim())
        .filter((name) => name !== "");
      const unknown = names.find((name) => !PLUGINS.some((plugin) => plugin === name));
      if (unknown !== undefined) {
        ctx.addIssue({
          code: "custom",
          message: `names "${unknown}", which is not a plugin. The plugins are ${PLUGINS.join(", ")}`,
        });
        return z.NEVER;
      }
      return PLUGINS.filter((plugin) => names.includes(plugin));
    }),
);

const Env = z.object({
  REDMINE_URL: z.url({
    protocol: /^https?$/,
    error: "must be an http or https URL, such as https://tracker.example.com/redmine",
  }),
  REDMINE_API_KEY: z
    .string({ error: "is required: the API key from My account in Redmine" })
    .trim()
    .min(1, { error: "is empty" })
    .refine((key) => !hasControlCharacter(key), {
      error: "holds a control character, such as a line break, which no API key has",
    }),
  REDMINE_VERSION: z.preprocess(
    blankToUndefined,
    z
      .string()
      .optional()
      .transform((raw, ctx) => {
        if (raw === undefined) {
          return undefined;
        }
        try {
          return parseRedmineVersion(raw);
        } catch (error) {
          if (!RedmineError.is(error, "invalid_input")) {
            throw error;
          }
          ctx.addIssue({ code: "custom", message: error.data.detail });
          return z.NEVER;
        }
      }),
  ),
  REDMINE_MCP_ACCESS: z.preprocess(
    blankToUndefined,
    z.enum(ACCESS_MODES, { error: `must be one of ${ACCESS_MODES.join(", ")}` }).optional(),
  ),
  REDMINE_MCP_FILES_DIR: z.preprocess(
    blankToUndefined,
    z
      .string()
      .optional()
      .transform((raw) => (raw === undefined ? undefined : resolve(raw)))
      .refine((dir) => dir === undefined || isDirectory(dir), {
        error: "must be an existing directory",
      }),
  ),
  REDMINE_MCP_READ_DIRS: z.preprocess(
    blankToUndefined,
    z
      .string()
      .optional()
      .transform((raw) =>
        raw === undefined
          ? undefined
          : raw
              .split(delimiter)
              .filter((dir) => dir.trim() !== "")
              .map((dir) => resolve(dir)),
      )
      .refine((dirs) => dirs === undefined || dirs.every(isDirectory), {
        error: `must be existing directories separated by ${delimiter}`,
      }),
  ),
  REDMINE_MCP_READ_ROOTS: z.preprocess(
    blankToUndefined,
    z.enum(["true", "false"], { error: "must be true or false" }).optional(),
  ),
  REDMINE_MCP_TOOLS: toolList,
  "--tools": toolList,
  REDMINE_MCP_TEXT_FORMATTING: z.preprocess(
    blankToUndefined,
    z.enum(TEXT_FORMATTINGS, { error: `must be one of ${TEXT_FORMATTINGS.join(", ")}` }).optional(),
  ),
  REDMINE_MCP_PLUGINS: pluginList,
  "--plugins": pluginList,
  REDMINE_MCP_MAX_RESULT_BYTES: z.preprocess(
    blankToUndefined,
    z
      .string()
      .regex(/^\d+$/, { error: `must be a whole number of bytes, such as ${DEFAULT_RESULT_BYTES}` })
      .transform(Number)
      .refine((bytes) => bytes >= MIN_RESULT_BYTES, {
        error: `must be at least ${MIN_RESULT_BYTES} bytes`,
      })
      .refine((bytes) => bytes <= MAX_RESULT_BYTES, {
        error: `must be at most ${MAX_RESULT_BYTES} bytes, because Claude Code keeps at most 500000 characters inline`,
      })
      .optional(),
  ),
});

const PORT = "must be a port from 0 to 65535, where 0 picks a free one";

/** URL parsing keeps a `*` in a hostname, so a wildcard passes as one and then matches only itself. */
const noWildcards = (entries: Array<string>) => entries.every((entry) => !entry.includes("*"));
const WILDCARDS = "does not support wildcards: repeat the flag for each hostname";

const NOT_READ_OVER_HTTP = {
  REDMINE_API_KEY: `each request sends its own key in ${API_KEY_HEADER}`,
  REDMINE_MCP_FILES_DIR: "clients over HTTP cannot use the server's local files",
  REDMINE_MCP_READ_DIRS: "clients over HTTP cannot use the server's local files",
  REDMINE_MCP_READ_ROOTS: "the files of a client over HTTP are not on the server's machine",
} as const;

const optionalText = z.preprocess(blankToUndefined, z.string().trim().optional());

const wholeNumber = (error: string) =>
  z.preprocess(
    blankToUndefined,
    z
      .string()
      .regex(/^\d+$/, { error })
      .transform(Number)
      .refine(Number.isSafeInteger, { error })
      .optional(),
  );

const authSecret = z.preprocess(
  blankToUndefined,
  z.string().refine(isStrongSecret, { error: SECRET_RULE }).optional(),
);

const OAUTH_ONLY = [
  "REDMINE_MCP_AUTH_PREVIOUS_SECRET",
  "REDMINE_OAUTH_CLIENT_ID",
  "REDMINE_OAUTH_CLIENT_SECRET",
  "REDMINE_PUBLIC_URL",
  "--api-key-login",
  "--allow-client",
] as const;

const UPLOAD_LINK_SETTINGS = [
  "REDMINE_MCP_UPLOAD_LINK_MAX_BYTES",
  "REDMINE_MCP_UPLOAD_LINK_SECONDS",
] as const;

const HttpSettings = Env.omit({
  REDMINE_API_KEY: true,
  REDMINE_MCP_FILES_DIR: true,
  REDMINE_MCP_READ_DIRS: true,
  REDMINE_MCP_READ_ROOTS: true,
})
  .extend({
    REDMINE_MCP_PUBLIC_URL: optionalText,
    REDMINE_MCP_AUTH_SECRET: authSecret,
    REDMINE_MCP_AUTH_PREVIOUS_SECRET: authSecret,
    REDMINE_OAUTH_CLIENT_ID: optionalText,
    REDMINE_OAUTH_CLIENT_SECRET: optionalText,
    REDMINE_MCP_UPLOAD_LINK_MAX_BYTES: wholeNumber(
      `must be a whole number of bytes, such as ${MAX_UPLOAD_BYTES}`,
    ).refine((bytes) => bytes === undefined || bytes >= 1, { error: "must be at least 1" }),
    REDMINE_MCP_UPLOAD_LINK_SECONDS: wholeNumber(
      `must be a whole number of seconds from 1 to ${MAX_UPLOAD_LINK_SECONDS}`,
    ).refine(
      (seconds) => seconds === undefined || (seconds >= 1 && seconds <= MAX_UPLOAD_LINK_SECONDS),
      { error: `must be from 1 to ${MAX_UPLOAD_LINK_SECONDS} seconds` },
    ),
    REDMINE_PUBLIC_URL: z.preprocess(
      blankToUndefined,
      z
        .url({
          protocol: /^https?$/,
          error: "must be an http or https URL, such as https://tracker.example.com/redmine",
        })
        .optional(),
    ),
    "--port": z
      .string()
      .regex(/^\d{1,5}$/, { error: PORT })
      .transform(Number)
      .refine((port) => port <= 65_535, { error: PORT })
      .default(DEFAULT_PORT),
    "--host": z.string().trim().min(1, { error: "is empty" }).default("127.0.0.1"),
    "--allow-origin": z
      .array(z.string())
      .refine(noWildcards, { error: WILDCARDS })
      .refine((entries) => entries.every((entry) => isHostname(entry) || isOrigin(entry)), {
        error:
          "takes a hostname such as app.example.com or an origin such as https://app.example.com, in lowercase and without a path",
      })
      .default([]),
    "--allow-host": z
      .array(z.string())
      .refine(noWildcards, { error: WILDCARDS })
      .refine((entries) => entries.every(isHostname), {
        error: "takes a hostname such as mcp.example.com, in lowercase and without a port",
      })
      .default([]),
    "--api-key-login": z.boolean().optional(),
    "--allow-client": z
      .array(z.string())
      .refine(noWildcards, { error: WILDCARDS })
      .refine((entries) => entries.every(isHostname), {
        error: "takes a hostname such as claude.ai, in lowercase",
      })
      .optional(),
  })
  .superRefine((settings, ctx) => {
    const issue = (path: string, message: string) =>
      ctx.addIssue({ code: "custom", path: [path], message });
    const oauth = settings.REDMINE_MCP_AUTH_SECRET !== undefined;
    if (settings.REDMINE_MCP_PUBLIC_URL !== undefined) {
      const problem = publicUrlProblem(settings.REDMINE_MCP_PUBLIC_URL, oauth);
      if (problem !== undefined) {
        issue("REDMINE_MCP_PUBLIC_URL", problem);
      }
    }
    for (const name of UPLOAD_LINK_SETTINGS) {
      if (settings[name] !== undefined && !hostsUploadLinks(settings.REDMINE_MCP_PUBLIC_URL)) {
        issue(name, "needs REDMINE_MCP_PUBLIC_URL to be https, or http on localhost");
      }
    }
    if (!oauth) {
      for (const name of OAUTH_ONLY) {
        if (settings[name] !== undefined) {
          issue(name, "needs REDMINE_MCP_AUTH_SECRET");
        }
      }
      return;
    }
    if (settings.REDMINE_MCP_PUBLIC_URL === undefined) {
      issue(
        "REDMINE_MCP_AUTH_SECRET",
        "needs REDMINE_MCP_PUBLIC_URL, the URL clients reach /mcp at",
      );
    }
    const app = settings.REDMINE_OAUTH_CLIENT_ID ?? settings.REDMINE_OAUTH_CLIENT_SECRET;
    if (settings["--api-key-login"]) {
      if (app !== undefined) {
        issue(
          "--api-key-login",
          "replaces the Redmine application: unset REDMINE_OAUTH_CLIENT_ID and REDMINE_OAUTH_CLIENT_SECRET",
        );
      }
      return;
    }
    for (const name of ["REDMINE_OAUTH_CLIENT_ID", "REDMINE_OAUTH_CLIENT_SECRET"] as const) {
      if (settings[name] === undefined) {
        issue(name, "is required with REDMINE_MCP_AUTH_SECRET, unless --api-key-login is given");
      }
    }
  });

const HTTP_FLAGS = [
  "port",
  "host",
  "allow-origin",
  "allow-host",
  "api-key-login",
  "allow-client",
] as const;

interface Flags {
  "read-only"?: boolean;
  "no-delete"?: boolean;
  tools?: Array<string>;
  plugins?: Array<string>;
  "dangerously-reveal-api-keys"?: boolean;
  http?: boolean;
  port?: string;
  host?: string;
  "allow-origin"?: Array<string>;
  "allow-host"?: Array<string>;
  "api-key-login"?: boolean;
  "allow-client"?: Array<string>;
  help?: boolean;
}

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

export function parseCli(
  argv: ReadonlyArray<string>,
  env: Readonly<Record<string, string | undefined>>,
): CliCommand {
  let flags: Flags;
  try {
    flags = parseArgs({
      args: [...argv],
      options: {
        "read-only": { type: "boolean" },
        "no-delete": { type: "boolean" },
        tools: { type: "string", multiple: true },
        plugins: { type: "string", multiple: true },
        "dangerously-reveal-api-keys": { type: "boolean" },
        http: { type: "boolean" },
        port: { type: "string" },
        host: { type: "string" },
        "allow-origin": { type: "string", multiple: true },
        "allow-host": { type: "string", multiple: true },
        "api-key-login": { type: "boolean" },
        "allow-client": { type: "string", multiple: true },
        help: { type: "boolean", short: "h" },
      },
      strict: true,
      allowPositionals: false,
    }).values;
  } catch (error) {
    return { kind: "error", message: error instanceof Error ? error.message : String(error) };
  }
  if (flags.help) {
    return { kind: "help" };
  }
  if (flags.http) {
    return httpCommand(flags, env);
  }
  const stray = HTTP_FLAGS.filter((flag) => flags[flag] !== undefined);
  if (stray.length > 0) {
    return {
      kind: "error",
      message: `${stray.map((flag) => `--${flag}`).join(", ")} need${stray.length === 1 ? "s" : ""} --http`,
    };
  }

  const parsed = Env.safeParse({
    ...env,
    "--tools": flags.tools?.join(","),
    "--plugins": flags.plugins?.join(","),
  });
  if (!parsed.success) {
    return invalid(parsed.error);
  }
  const tools = requestedTools(
    parsed.data,
    flags,
    { filesDir: "Set one with REDMINE_MCP_FILES_DIR.", uploadLinks: STDIO_UPLOAD_LINKS },
    { dir: parsed.data.REDMINE_MCP_FILES_DIR },
  );
  if ("problem" in tools) {
    return { kind: "error", message: tools.problem };
  }
  const {
    REDMINE_URL,
    REDMINE_API_KEY,
    REDMINE_VERSION,
    REDMINE_MCP_ACCESS,
    REDMINE_MCP_FILES_DIR,
    REDMINE_MCP_READ_DIRS,
    REDMINE_MCP_READ_ROOTS,
    REDMINE_MCP_MAX_RESULT_BYTES,
    REDMINE_MCP_TEXT_FORMATTING,
  } = parsed.data;
  const plugins = requestedPlugins(parsed.data);
  const readRoots = REDMINE_MCP_READ_ROOTS === "true";
  if (REDMINE_MCP_FILES_DIR === undefined && (REDMINE_MCP_READ_DIRS !== undefined || readRoots)) {
    return {
      kind: "error",
      message: `${REDMINE_MCP_READ_DIRS === undefined ? "REDMINE_MCP_READ_ROOTS" : "REDMINE_MCP_READ_DIRS"} needs REDMINE_MCP_FILES_DIR, the directory attachments_upload reads relative paths from and attachments_save writes to`,
    };
  }
  return {
    kind: "serve",
    config: {
      baseUrl: REDMINE_URL,
      auth: { apiKey: REDMINE_API_KEY },
      ...(REDMINE_VERSION === undefined ? {} : { version: REDMINE_VERSION }),
      access: requestedAccess(REDMINE_MCP_ACCESS, flags),
    },
    ...(REDMINE_MCP_FILES_DIR === undefined ? {} : { filesDir: REDMINE_MCP_FILES_DIR }),
    ...(REDMINE_MCP_READ_DIRS === undefined ? {} : { readDirs: REDMINE_MCP_READ_DIRS }),
    ...(readRoots ? { readRoots } : {}),
    ...(flags["dangerously-reveal-api-keys"] ? { dangerouslyRevealApiKeys: true } : {}),
    ...(REDMINE_MCP_MAX_RESULT_BYTES === undefined
      ? {}
      : { maxResultBytes: REDMINE_MCP_MAX_RESULT_BYTES }),
    ...(REDMINE_MCP_TEXT_FORMATTING === undefined
      ? {}
      : { textFormatting: REDMINE_MCP_TEXT_FORMATTING }),
    ...(plugins.length === 0 ? {} : { plugins }),
    ...tools,
  };
}

function httpCommand(flags: Flags, env: Readonly<Record<string, string | undefined>>): CliCommand {
  if (flags["dangerously-reveal-api-keys"]) {
    return {
      kind: "error",
      message:
        "--dangerously-reveal-api-keys works only over stdio, where the person who starts the server owns the key",
    };
  }
  const parsed = HttpSettings.safeParse({
    ...env,
    "--tools": flags.tools?.join(","),
    "--plugins": flags.plugins?.join(","),
    "--port": flags.port,
    "--host": flags.host,
    "--allow-origin": flags["allow-origin"],
    "--allow-host": flags["allow-host"],
    "--api-key-login": flags["api-key-login"],
    "--allow-client": flags["allow-client"],
  });
  if (!parsed.success) {
    return invalid(parsed.error);
  }
  const settings = parsed.data;
  const tools = requestedTools(
    settings,
    flags,
    { filesDir: SERVES_NO_FILES, uploadLinks: HTTP_UPLOAD_LINKS },
    {
      uploadLinks: servedUploadLinks(
        settings.REDMINE_MCP_PUBLIC_URL,
        settings.REDMINE_MCP_UPLOAD_LINK_MAX_BYTES,
      ),
    },
  );
  if ("problem" in tools) {
    return { kind: "error", message: tools.problem };
  }
  const { REDMINE_URL, REDMINE_VERSION, REDMINE_MCP_ACCESS, REDMINE_MCP_PUBLIC_URL } = settings;
  const { REDMINE_MCP_MAX_RESULT_BYTES, REDMINE_MCP_TEXT_FORMATTING } = settings;
  const {
    REDMINE_MCP_UPLOAD_LINK_MAX_BYTES: maxBytes,
    REDMINE_MCP_UPLOAD_LINK_SECONDS: linkSeconds,
  } = settings;
  const { "--port": port, "--host": host, "--allow-origin": allowedOrigins } = settings;
  const plugins = requestedPlugins(settings);
  const proxyHosts = settings["--allow-host"];
  const loopback =
    host === "localhost" || host === "::1" || (isIPv4(host) && host.startsWith("127."));
  const hostnames = [...localhostAllowedHostnames(), isIPv6(host) ? `[${host}]` : host];
  const publicHost = REDMINE_MCP_PUBLIC_URL && new URL(REDMINE_MCP_PUBLIC_URL).hostname;
  if (publicHost && !hostnames.includes(publicHost)) {
    hostnames.push(publicHost);
  }
  for (const name of proxyHosts) {
    if (!hostnames.includes(name)) {
      hostnames.push(name);
    }
  }
  const guardDnsRebinding = loopback || proxyHosts.length > 0;
  const oauth = oauthOptions(settings);
  return {
    kind: "http",
    host,
    port,
    options: {
      baseUrl: REDMINE_URL,
      ...(REDMINE_VERSION === undefined ? {} : { version: REDMINE_VERSION }),
      access: requestedAccess(REDMINE_MCP_ACCESS, flags),
      allowedOrigins,
      ...(guardDnsRebinding ? { allowedHosts: hostnames } : {}),
      ...(REDMINE_MCP_PUBLIC_URL === undefined ? {} : { publicUrl: REDMINE_MCP_PUBLIC_URL }),
      ...(oauth === undefined ? {} : { oauth }),
      ...(REDMINE_MCP_MAX_RESULT_BYTES === undefined
        ? {}
        : { maxResultBytes: REDMINE_MCP_MAX_RESULT_BYTES }),
      ...(REDMINE_MCP_TEXT_FORMATTING === undefined
        ? {}
        : { textFormatting: REDMINE_MCP_TEXT_FORMATTING }),
      ...(plugins.length === 0 ? {} : { plugins }),
      ...(maxBytes === undefined && linkSeconds === undefined
        ? {}
        : {
            uploadLinks: {
              ...(maxBytes === undefined ? {} : { maxBytes }),
              ...(linkSeconds === undefined ? {} : { ttlSeconds: linkSeconds }),
            },
          }),
      ...tools,
    },
    warnings: Object.entries(NOT_READ_OVER_HTTP)
      .filter(([name]) => blankToUndefined(env[name]) !== undefined)
      .map(([name, why]) => `${name} is ignored over HTTP; ${why}`),
  };
}

function oauthOptions(settings: z.infer<typeof HttpSettings>): RedmineOAuthOptions | undefined {
  const secret = settings.REDMINE_MCP_AUTH_SECRET;
  if (secret === undefined) {
    return undefined;
  }
  const shared = {
    secret,
    ...(settings.REDMINE_MCP_AUTH_PREVIOUS_SECRET === undefined
      ? {}
      : { previousSecret: settings.REDMINE_MCP_AUTH_PREVIOUS_SECRET }),
    ...(settings.REDMINE_PUBLIC_URL === undefined
      ? {}
      : { redminePublicUrl: settings.REDMINE_PUBLIC_URL }),
    ...(settings["--allow-client"] === undefined
      ? {}
      : { allowedClientHosts: settings["--allow-client"] }),
    fetchClientMetadata: publicFetch,
    store: memoryGrantStore(),
  };
  const { REDMINE_OAUTH_CLIENT_ID: clientId, REDMINE_OAUTH_CLIENT_SECRET: clientSecret } = settings;
  return clientId !== undefined && clientSecret !== undefined
    ? { ...shared, redmineApp: { clientId, clientSecret } }
    : { ...shared, apiKeyLogin: true };
}

function requestedPlugins(
  settings: Pick<z.infer<typeof Env>, "REDMINE_MCP_PLUGINS" | "--plugins">,
): ReadonlyArray<Plugin> {
  const { REDMINE_MCP_PLUGINS: fromEnv = [], "--plugins": fromFlag = [] } = settings;
  return PLUGINS.filter((plugin) => fromEnv.includes(plugin) || fromFlag.includes(plugin));
}

function requestedTools(
  settings: Pick<
    z.infer<typeof Env>,
    | "REDMINE_MCP_TOOLS"
    | "--tools"
    | "REDMINE_MCP_ACCESS"
    | "REDMINE_VERSION"
    | "REDMINE_MCP_PLUGINS"
    | "--plugins"
  >,
  flags: Flags,
  remedies: { readonly filesDir: string; readonly uploadLinks: string },
  workflow?: WorkflowSettings,
): { readonly tools?: ReadonlyArray<string> } | { readonly problem: string } {
  const { REDMINE_MCP_TOOLS: fromEnv, "--tools": fromFlag } = settings;
  if (fromEnv === undefined && fromFlag === undefined) {
    return {};
  }
  const tools = new Set(
    [...(fromEnv ?? fromFlag ?? [])].filter((name) => fromFlag?.has(name) ?? true),
  );
  if (tools.size === 0) {
    return { problem: "REDMINE_MCP_TOOLS and --tools have no tool in common" };
  }
  const setting =
    fromEnv === undefined
      ? "--tools selects"
      : fromFlag === undefined
        ? "REDMINE_MCP_TOOLS selects"
        : "REDMINE_MCP_TOOLS and --tools select";
  const access = requestedAccess(settings.REDMINE_MCP_ACCESS, flags);
  const none = noneListed(tools, access, settings.REDMINE_VERSION, {
    ...workflow,
    plugins: requestedPlugins(settings),
  });
  return none === undefined
    ? { tools: [...tools] }
    : {
        problem: `${setting} ${noneListedProblem(none, { plugin: CLI_PLUGINS, ...remedies })}`,
      };
}

function requestedAccess(fromEnv: Access | undefined, flags: Flags): Access {
  return strictest(
    fromEnv ?? "full",
    ...(flags["no-delete"] ? (["no-delete"] as const) : []),
    ...(flags["read-only"] ? (["read-only"] as const) : []),
  );
}

function invalid(error: z.ZodError): CliCommand {
  const lines = error.issues.map((issue) => `${issue.path.join(".")} ${issue.message}`);
  return { kind: "error", message: lines.join("\n") };
}

/** What the SDK compares an Origin against: the hostname URL parsing yields, lowercase, IPv6 in brackets. */
function isHostname(value: string): boolean {
  try {
    return new URL(`http://${value}`).hostname === value;
  } catch {
    return false;
  }
}
