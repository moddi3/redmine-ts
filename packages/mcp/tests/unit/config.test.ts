import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { describe, expect, it, onTestFinished } from "vite-plus/test";
import { parseCli } from "../../src/config.ts";
import { createRedmineMcpHandler } from "../../src/http.ts";
import { publicFetch } from "../../src/node.ts";

const KEY = "0d1e2a3d4b5e6e7f8a9b0c1d2e3f4a5b6c7d8e9f";
const env = { REDMINE_URL: "https://tracker.example.com/redmine", REDMINE_API_KEY: KEY };

describe("parseCli", () => {
  it("builds the client config from the environment, full access by default", () => {
    expect(parseCli([], env)).toEqual({
      kind: "serve",
      config: {
        baseUrl: "https://tracker.example.com/redmine",
        auth: { apiKey: KEY },
        access: "full",
      },
    });
  });

  it("reads REDMINE_VERSION as a supported x.y", () => {
    expect(parseCli([], { ...env, REDMINE_VERSION: "6.1.3" })).toMatchObject({
      config: { version: "6.1" },
    });
  });

  it.each([
    [[], "no-delete", "no-delete"],
    [["--no-delete"], undefined, "no-delete"],
    [["--read-only"], undefined, "read-only"],
    [["--no-delete"], "read-only", "read-only"],
    [["--read-only"], "no-delete", "read-only"],
    [["--read-only", "--no-delete"], "full", "read-only"],
    [[], "", "full"],
  ] as const)(
    "picks the strictest of flags %j and REDMINE_MCP_ACCESS=%s",
    (argv, access, expected) => {
      const command = parseCli(argv, { ...env, REDMINE_MCP_ACCESS: access });
      expect(command).toMatchObject({ kind: "serve", config: { access: expected } });
    },
  );

  it.each([
    [{ REDMINE_URL: "tracker.example.com" }, "REDMINE_URL must be an http or https URL"],
    [{ REDMINE_URL: "ftp://tracker.example.com" }, "REDMINE_URL must be an http or https URL"],
    [{ REDMINE_API_KEY: undefined }, "REDMINE_API_KEY is required"],
    [{ REDMINE_API_KEY: "  " }, "REDMINE_API_KEY is empty"],
    [{ REDMINE_VERSION: "5.1" }, 'REDMINE_VERSION unsupported Redmine version "5.1"'],
    [
      { REDMINE_MCP_ACCESS: "readonly" },
      "REDMINE_MCP_ACCESS must be one of full, no-delete, read-only",
    ],
  ])("explains a bad setting %j", (override, message) => {
    const command = parseCli([], { ...env, ...override });
    expect(command.kind).toBe("error");
    expect(command.kind === "error" && command.message).toContain(message);
  });

  it("reads REDMINE_MCP_FILES_DIR as an absolute directory", () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "redmine-mcp-config-")));
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
    expect(parseCli([], { ...env, REDMINE_MCP_FILES_DIR: dir })).toMatchObject({
      kind: "serve",
      filesDir: dir,
    });
    expect(
      parseCli([], { ...env, REDMINE_MCP_FILES_DIR: relative(process.cwd(), dir) }),
    ).toMatchObject({
      filesDir: dir,
    });
    expect(parseCli([], { ...env, REDMINE_MCP_FILES_DIR: " " })).not.toHaveProperty("filesDir");
  });

  it.each(["missing", "file"])("refuses a REDMINE_MCP_FILES_DIR that is a %s", (what) => {
    const dir = mkdtempSync(join(tmpdir(), "redmine-mcp-config-"));
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
    const path = join(dir, what);
    if (what === "file") {
      writeFileSync(path, "");
    }
    const command = parseCli([], { ...env, REDMINE_MCP_FILES_DIR: path });
    expect(command).toEqual({
      kind: "error",
      message: "REDMINE_MCP_FILES_DIR must be an existing directory",
    });
  });

  it("reads REDMINE_MCP_MAX_RESULT_BYTES over stdio and HTTP", () => {
    const budget = { REDMINE_MCP_MAX_RESULT_BYTES: "60000" };
    expect(parseCli([], { ...env, ...budget })).toMatchObject({
      kind: "serve",
      maxResultBytes: 60_000,
    });
    expect(parseCli(["--http"], { REDMINE_URL: env.REDMINE_URL, ...budget })).toMatchObject({
      kind: "http",
      options: { maxResultBytes: 60_000 },
      warnings: [],
    });
    expect(parseCli([], { ...env, REDMINE_MCP_MAX_RESULT_BYTES: " " })).not.toHaveProperty(
      "maxResultBytes",
    );
    expect(parseCli([], { ...env, REDMINE_MCP_MAX_RESULT_BYTES: "499000" })).toMatchObject({
      maxResultBytes: 499_000,
    });
  });

  it.each([
    ["32k", "REDMINE_MCP_MAX_RESULT_BYTES must be a whole number of bytes, such as 32000"],
    ["-1", "REDMINE_MCP_MAX_RESULT_BYTES must be a whole number of bytes, such as 32000"],
    ["32", "REDMINE_MCP_MAX_RESULT_BYTES must be at least 1000 bytes"],
    ...["499001", "9007199254740993", "99999999999999999999"].map((value) => [
      value,
      "REDMINE_MCP_MAX_RESULT_BYTES must be at most 499000 bytes, because Claude Code keeps at most 500000 characters inline",
    ]),
  ])("refuses REDMINE_MCP_MAX_RESULT_BYTES=%s", (value, message) => {
    expect(parseCli([], { ...env, REDMINE_MCP_MAX_RESULT_BYTES: value })).toEqual({
      kind: "error",
      message,
    });
  });

  it("reads REDMINE_MCP_TEXT_FORMATTING over stdio and HTTP", () => {
    const textile = { REDMINE_MCP_TEXT_FORMATTING: "textile" };
    expect(parseCli([], { ...env, ...textile })).toMatchObject({
      kind: "serve",
      textFormatting: "textile",
    });
    expect(parseCli(["--http"], { REDMINE_URL: env.REDMINE_URL, ...textile })).toMatchObject({
      kind: "http",
      options: { textFormatting: "textile" },
      warnings: [],
    });
    expect(parseCli([], { ...env, REDMINE_MCP_TEXT_FORMATTING: " " })).not.toHaveProperty(
      "textFormatting",
    );
  });

  it.each([[[]], [["--http"]]])(
    "refuses an unknown REDMINE_MCP_TEXT_FORMATTING with %j",
    (argv) => {
      expect(parseCli(argv, { ...env, REDMINE_MCP_TEXT_FORMATTING: "markdown" })).toEqual({
        kind: "error",
        message: "REDMINE_MCP_TEXT_FORMATTING must be one of common_mark, textile, none",
      });
    },
  );

  it("reads REDMINE_MCP_PLUGINS and --plugins over stdio and HTTP, and turns on the plugins of both", () => {
    const checklists = { REDMINE_MCP_PLUGINS: " checklists , " };
    expect(parseCli([], { ...env, ...checklists })).toMatchObject({
      kind: "serve",
      plugins: ["checklists"],
    });
    expect(parseCli(["--plugins", "checklists"], env)).toMatchObject({ plugins: ["checklists"] });
    expect(
      parseCli(["--http", "--plugins", "checklists"], { REDMINE_URL: env.REDMINE_URL }),
    ).toMatchObject({ kind: "http", options: { plugins: ["checklists"] } });
    expect(parseCli([], { ...env, REDMINE_MCP_PLUGINS: " " })).not.toHaveProperty("plugins");
    expect(parseCli([], env)).not.toHaveProperty("plugins");
  });

  it.each([
    [[], { REDMINE_MCP_PLUGINS: "checklists,agile" }, "REDMINE_MCP_PLUGINS"],
    [["--http"], { REDMINE_MCP_PLUGINS: "agile" }, "REDMINE_MCP_PLUGINS"],
    [["--plugins", "agile"], {}, "--plugins"],
  ])("refuses an unknown plugin with %j", (argv, settings, name) => {
    expect(parseCli(argv, { ...env, ...settings })).toEqual({
      kind: "error",
      message: `${name} names "agile", which is not a plugin. The plugins are checklists`,
    });
  });

  it("refuses REDMINE_MCP_TOOLS that selects only the checklists group without the plugin", () => {
    expect(parseCli([], { ...env, REDMINE_MCP_TOOLS: "checklists" })).toEqual({
      kind: "error",
      message:
        "REDMINE_MCP_TOOLS selects no tool that is listed without the checklists plugin setting (REDMINE_MCP_PLUGINS, --plugins, or the plugins option), which checklists_update needs",
    });
    expect(
      parseCli([], { ...env, REDMINE_MCP_TOOLS: "checklists", REDMINE_MCP_PLUGINS: "checklists" }),
    ).toMatchObject({ kind: "serve", tools: ["checklists_update"], plugins: ["checklists"] });
  });

  it("never echoes the API key", () => {
    const command = parseCli([], {
      REDMINE_URL: KEY,
      REDMINE_API_KEY: KEY,
      REDMINE_MCP_ACCESS: KEY,
    });
    expect(command.kind).toBe("error");
    expect(JSON.stringify(command)).not.toContain(KEY);
  });

  it("reveals API keys with --dangerously-reveal-api-keys over stdio and refuses it over HTTP", () => {
    expect(parseCli(["--dangerously-reveal-api-keys"], env)).toMatchObject({
      kind: "serve",
      dangerouslyRevealApiKeys: true,
    });
    expect(
      parseCli(["--http", "--dangerously-reveal-api-keys"], { REDMINE_URL: env.REDMINE_URL }),
    ).toMatchObject({
      kind: "error",
      message: expect.stringContaining("--dangerously-reveal-api-keys"),
    });
  });

  it("refuses an unknown flag and answers --help", () => {
    expect(parseCli(["--write"], env).kind).toBe("error");
    expect(parseCli(["--help"], {})).toEqual({ kind: "help" });
  });
});

describe("parseCli --http", () => {
  const url = { REDMINE_URL: "https://tracker.example.com/redmine" };
  const LOCAL = ["localhost", "127.0.0.1", "[::1]"];

  it("serves loopback on 3737 with Host checks and no Origin allowed, without REDMINE_API_KEY", () => {
    expect(parseCli(["--http"], url)).toEqual({
      kind: "http",
      host: "127.0.0.1",
      port: 3737,
      options: {
        baseUrl: "https://tracker.example.com/redmine",
        access: "full",
        allowedOrigins: [],
        allowedHosts: [...LOCAL, "127.0.0.1"],
      },
      warnings: [],
    });
  });

  it("warns about REDMINE_API_KEY and keeps it out of the command", () => {
    const command = parseCli(["--http"], env);
    expect(command).toMatchObject({
      kind: "http",
      warnings: [
        "REDMINE_API_KEY is ignored over HTTP; each request sends its own key in X-Redmine-API-Key",
      ],
    });
    expect(JSON.stringify(command)).not.toContain(KEY);
    expect(parseCli(["--http"], { ...url, REDMINE_API_KEY: " " })).toMatchObject({ warnings: [] });
  });

  it("warns about REDMINE_MCP_FILES_DIR instead of reading it, even when it is not a directory", () => {
    const command = parseCli(["--http"], { ...url, REDMINE_MCP_FILES_DIR: "/no/such/dir" });
    expect(command).toMatchObject({
      kind: "http",
      warnings: [
        "REDMINE_MCP_FILES_DIR is ignored over HTTP; clients over HTTP cannot use the server's local files",
      ],
    });
  });

  it.each([
    [["--host", "0.0.0.0"], "0.0.0.0", undefined],
    [["--host", "::1"], "::1", [...LOCAL, "[::1]"]],
    [["--host", "127.0.0.2"], "127.0.0.2", [...LOCAL, "127.0.0.2"]],
    [["--host", "localhost"], "localhost", [...LOCAL, "localhost"]],
  ] as const)("checks Host for %j only on loopback", (argv, host, allowedHosts) => {
    const command = parseCli(["--http", ...argv], url);
    expect(command).toMatchObject({ kind: "http", host });
    expect(command.kind === "http" && command.options.allowedHosts).toEqual(allowedHosts);
  });

  it.each(["127.0.0.1", "0.0.0.0"])(
    "accepts each --allow-host hostname in Host on %s, next to localhost, and refuses others",
    async (host) => {
      const argv = ["--http", "--host", host, "--allow-host", "mcp.example.com"];
      const command = parseCli([...argv, "--allow-host", "[fd00::1]"], url);
      if (command.kind !== "http") {
        throw new Error(JSON.stringify(command));
      }
      const handle = createRedmineMcpHandler(command.options);
      const status = async (hostHeader: string) =>
        (await handle(new Request("http://localhost/mcp", { headers: { host: hostHeader } })))
          .status;
      const missingKey = 401;
      const refusedHost = 403;
      expect(await status("mcp.example.com")).toBe(missingKey);
      expect(await status("mcp.example.com:443")).toBe(missingKey);
      expect(await status("[fd00::1]:3737")).toBe(missingKey);
      expect(await status("localhost:3737")).toBe(missingKey);
      expect(await status("evil.example")).toBe(refusedHost);
    },
  );

  it.each([
    ["0", 0],
    ["8080", 8080],
    ["65535", 65_535],
  ])("takes --port %s", (port, expected) => {
    expect(parseCli(["--http", "--port", port], url)).toMatchObject({ port: expected });
  });

  it("collects repeated --allow-origin hostnames and origins and applies the strictest access", () => {
    const argv = [
      "--http",
      "--allow-origin",
      "app.example.com",
      "--allow-origin",
      "[::1]",
      "--allow-origin",
      "https://inspector.example.com:6274",
    ];
    const command = parseCli([...argv, "--no-delete"], { ...url, REDMINE_VERSION: "6.1" });
    expect(command).toMatchObject({
      kind: "http",
      options: {
        allowedOrigins: ["app.example.com", "[::1]", "https://inspector.example.com:6274"],
        access: "no-delete",
        version: "6.1",
      },
    });
  });

  it.each([
    [["--port", "65536"], "--port must be a port from 0 to 65535"],
    [["--port=-1"], "--port must be a port"],
    [["--port", "http"], "--port must be a port"],
    [["--host", " "], "--host is empty"],
    [["--allow-origin", "https://app.example.com/app"], "--allow-origin takes a hostname"],
    [["--allow-origin", "https://app.example.com/"], "--allow-origin takes a hostname"],
    [["--allow-origin", "https://App.Example.com"], "--allow-origin takes a hostname"],
    [["--allow-origin", "ftp://app.example.com"], "--allow-origin takes a hostname"],
    [["--allow-origin", "app.example.com:8443"], "--allow-origin takes a hostname"],
    [["--allow-origin", "App.Example.com"], "--allow-origin takes a hostname"],
    [["--allow-host", "Mcp.Example.com"], "--allow-host takes a hostname"],
    [["--allow-host", "mcp.example.com:443"], "--allow-host takes a hostname"],
    [["--allow-host", "https://mcp.example.com"], "--allow-host takes a hostname"],
    [["--allow-host", "*.example.com"], "--allow-host does not support wildcards"],
    [["--allow-origin", "*"], "--allow-origin does not support wildcards"],
    [["--allow-origin", "https://*.example.com"], "--allow-origin does not support wildcards"],
  ])("explains a bad flag %j", (argv, message) => {
    const command = parseCli(["--http", ...argv], url);
    expect(command.kind === "error" && command.message).toContain(message);
  });

  it("still needs REDMINE_URL, and refuses HTTP flags without --http", () => {
    expect(parseCli(["--http"], {})).toMatchObject({
      kind: "error",
      message: expect.stringContaining("REDMINE_URL"),
    });
    expect(parseCli(["--host", "::"], env)).toEqual({
      kind: "error",
      message: "--host needs --http",
    });
    expect(parseCli(["--port", "80", "--allow-origin", "a.example"], env)).toEqual({
      kind: "error",
      message: "--port, --allow-origin need --http",
    });
    expect(parseCli(["--allow-host", "mcp.example.com"], env)).toEqual({
      kind: "error",
      message: "--allow-host needs --http",
    });
  });
});

describe("parseCli --http with upload links", () => {
  const https = {
    REDMINE_URL: "https://tracker.example.com/redmine",
    REDMINE_MCP_PUBLIC_URL: "https://mcp.example.com/mcp",
  };

  it("passes the link settings to the handler", () => {
    expect(
      parseCli(["--http"], {
        ...https,
        REDMINE_MCP_UPLOAD_LINK_MAX_BYTES: "1048576",
        REDMINE_MCP_UPLOAD_LINK_SECONDS: "120",
      }),
    ).toMatchObject({
      kind: "http",
      options: { uploadLinks: { maxBytes: 1_048_576, ttlSeconds: 120 } },
    });
    const command = parseCli(["--http"], https);
    expect(command.kind === "http" && command.options).not.toHaveProperty("uploadLinks");
  });

  it.each([
    [{ REDMINE_MCP_UPLOAD_LINK_MAX_BYTES: "5MiB" }, "must be a whole number of bytes"],
    [{ REDMINE_MCP_UPLOAD_LINK_MAX_BYTES: "0" }, "must be at least 1"],
    [{ REDMINE_MCP_UPLOAD_LINK_MAX_BYTES: "99999999999999999999" }, "must be a whole number"],
    [{ REDMINE_MCP_UPLOAD_LINK_SECONDS: "99999999999999999999" }, "must be a whole number"],
    [{ REDMINE_MCP_UPLOAD_LINK_SECONDS: "0" }, "must be from 1 to 3600 seconds"],
    [{ REDMINE_MCP_UPLOAD_LINK_SECONDS: "3601" }, "must be from 1 to 3600 seconds"],
    [
      {
        REDMINE_MCP_UPLOAD_LINK_SECONDS: "60",
        REDMINE_MCP_PUBLIC_URL: "http://mcp.example.com/mcp",
      },
      "REDMINE_MCP_UPLOAD_LINK_SECONDS needs REDMINE_MCP_PUBLIC_URL to be https, or http on localhost",
    ],
    [
      { REDMINE_MCP_UPLOAD_LINK_MAX_BYTES: "10", REDMINE_MCP_PUBLIC_URL: undefined },
      "REDMINE_MCP_UPLOAD_LINK_MAX_BYTES needs REDMINE_MCP_PUBLIC_URL",
    ],
  ])("refuses %j", (extra, message) => {
    const command = parseCli(["--http"], { ...https, ...extra });
    expect(command.kind).toBe("error");
    expect(command.kind === "error" && command.message).toContain(message);
  });

  it("lets --tools select attachments_upload_link where links are served", () => {
    expect(parseCli(["--http", "--tools", "attachments_upload_link"], https)).toMatchObject({
      kind: "http",
      options: { tools: ["attachments_upload_link"] },
    });
    const command = parseCli(["--http", "--tools", "attachments_upload_link"], {
      REDMINE_URL: https.REDMINE_URL,
    });
    expect(command.kind).toBe("error");
  });
});

describe("parseCli --http with OAuth", () => {
  const SECRET = "c2VjcmV0LXNlY3JldC1zZWNyZXQtc2VjcmV0LXNlY3JldA==";
  const oauth = {
    REDMINE_URL: "http://redmine:3000",
    REDMINE_MCP_PUBLIC_URL: "https://redmine.example.com/redmine/mcp",
    REDMINE_MCP_AUTH_SECRET: SECRET,
    REDMINE_OAUTH_CLIENT_ID: "app-id",
    REDMINE_OAUTH_CLIENT_SECRET: "app-secret",
  };

  it("builds the authorization server from the environment and checks Metadata URLs publicly", () => {
    const command = parseCli(["--http", "--allow-client", "claude.ai"], {
      ...oauth,
      REDMINE_PUBLIC_URL: "https://redmine.example.com/redmine",
      REDMINE_MCP_AUTH_PREVIOUS_SECRET: `old-${SECRET}`,
    });
    expect(command).toMatchObject({
      kind: "http",
      options: {
        baseUrl: "http://redmine:3000",
        publicUrl: "https://redmine.example.com/redmine/mcp",
        allowedHosts: ["localhost", "127.0.0.1", "[::1]", "127.0.0.1", "redmine.example.com"],
        oauth: {
          secret: SECRET,
          previousSecret: `old-${SECRET}`,
          redmineApp: { clientId: "app-id", clientSecret: "app-secret" },
          redminePublicUrl: "https://redmine.example.com/redmine",
          allowedClientHosts: ["claude.ai"],
          fetchClientMetadata: publicFetch,
          store: { consume: expect.any(Function), has: expect.any(Function) },
        },
      },
    });
  });

  it("takes --api-key-login instead of the Redmine application", () => {
    const { REDMINE_OAUTH_CLIENT_ID: _, REDMINE_OAUTH_CLIENT_SECRET: __, ...keys } = oauth;
    const command = parseCli(["--http", "--api-key-login"], keys);
    expect(command).toMatchObject({ kind: "http", options: { oauth: { apiKeyLogin: true } } });
    expect(command.kind === "http" && command.options.oauth).not.toHaveProperty("redmineApp");
  });

  it("serves a public URL's path without OAuth, unchanged otherwise", () => {
    const command = parseCli(["--http"], {
      REDMINE_URL: "http://redmine:3000",
      REDMINE_MCP_PUBLIC_URL: "http://example.com/mcp",
    });
    expect(command).toMatchObject({
      kind: "http",
      options: { publicUrl: "http://example.com/mcp" },
    });
    expect(command.kind === "http" && command.options).not.toHaveProperty("oauth");
  });

  it.each([
    [
      { REDMINE_MCP_AUTH_SECRET: "short" },
      [],
      "REDMINE_MCP_AUTH_SECRET must be at least 32 random characters",
    ],
    [
      { REDMINE_MCP_AUTH_SECRET: "redmine".repeat(6) },
      [],
      "REDMINE_MCP_AUTH_SECRET must be at least 32 random characters",
    ],
    [
      { REDMINE_MCP_PUBLIC_URL: "https://redmine.example.com/redmine/mcp/" },
      [],
      "REDMINE_MCP_PUBLIC_URL must be written as https://redmine.example.com/redmine/mcp",
    ],
    [
      { REDMINE_MCP_PUBLIC_URL: undefined },
      [],
      "REDMINE_MCP_AUTH_SECRET needs REDMINE_MCP_PUBLIC_URL",
    ],
    [
      { REDMINE_MCP_PUBLIC_URL: "http://redmine.example.com/mcp" },
      [],
      "REDMINE_MCP_PUBLIC_URL must be https for OAuth, except on localhost",
    ],
    [
      { REDMINE_MCP_PUBLIC_URL: "https://redmine.example.com/mcp#x" },
      [],
      "REDMINE_MCP_PUBLIC_URL must not carry a query, a fragment or credentials",
    ],
    [{ REDMINE_OAUTH_CLIENT_SECRET: " " }, [], "REDMINE_OAUTH_CLIENT_SECRET is required"],
    [{}, ["--api-key-login"], "--api-key-login replaces the Redmine application"],
    [{}, ["--allow-client", "https://claude.ai"], "--allow-client takes a hostname"],
    [{}, ["--allow-client", "*.example.com"], "--allow-client does not support wildcards"],
    [
      { REDMINE_MCP_AUTH_SECRET: undefined },
      [],
      "REDMINE_OAUTH_CLIENT_ID needs REDMINE_MCP_AUTH_SECRET",
    ],
    [
      {
        REDMINE_MCP_AUTH_SECRET: undefined,
        REDMINE_OAUTH_CLIENT_ID: undefined,
        REDMINE_OAUTH_CLIENT_SECRET: undefined,
      },
      ["--api-key-login"],
      "--api-key-login needs REDMINE_MCP_AUTH_SECRET",
    ],
  ] as const)("explains %j %j", (override, argv, message) => {
    const command = parseCli(["--http", ...argv], { ...oauth, ...override });
    expect(command.kind === "error" && command.message).toContain(message);
    expect(JSON.stringify(command)).not.toMatch(/app-secret|c2VjcmV0/);
  });

  it("refuses the OAuth flags without --http", () => {
    expect(parseCli(["--api-key-login", "--allow-client", "claude.ai"], env)).toEqual({
      kind: "error",
      message: "--api-key-login, --allow-client need --http",
    });
  });
});
