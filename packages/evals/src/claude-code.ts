import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runChild } from "./child.ts";
import type { Exit } from "./child.ts";
import { fieldsOf, mentionsLimit, numberAt, parseLine, stringAt } from "./events.ts";
import type { AgentTrace, Fields, Tokens } from "./events.ts";
import { proxy } from "./opencode.ts";
import type { ServerSpec } from "./opencode.ts";

export const CLAUDE_CODE_MODEL = "claude-haiku-5-5";

const server = "redmine";
const toolPrefix = `mcp__${server}__`;
/** Claude Code's tool search, which loads deferred MCP tools. The runs keep it, as users have it. */
const toolSearch = "ToolSearch";

export interface ClaudeCodeBox {
  project: string;
  home: string;
  tmp: string;
  mcpConfig: string;
  callLog: string;
  remove(): Promise<void>;
}

export function claudeCodeMcpConfig(spec: Omit<ServerSpec, "codemode">, callLog: string) {
  return {
    mcpServers: {
      [server]: {
        type: "stdio",
        command: process.execPath,
        args: [proxy, callLog, "--", ...spec.command],
        env: { REDMINE_URL: spec.url, REDMINE_API_KEY: spec.apiKey },
      },
    },
  };
}

export async function claudeCodeSandbox(
  spec: Omit<ServerSpec, "codemode">,
): Promise<ClaudeCodeBox> {
  const dir = await realpath(await mkdtemp(join(tmpdir(), "redmine-eval-")));
  const box = {
    project: join(dir, "project"),
    home: join(dir, "home"),
    tmp: join(dir, "tmp"),
    mcpConfig: join(dir, "mcp.json"),
    callLog: join(dir, "mcp-calls.jsonl"),
    remove: () => rm(dir, { recursive: true, force: true }),
  };
  await Promise.all([mkdir(box.project), mkdir(box.home), mkdir(box.tmp)]);
  await writeFile(box.callLog, "");
  await writeFile(box.mcpConfig, JSON.stringify(claudeCodeMcpConfig(spec, box.callLog), null, 2));
  return box;
}

const authVariables = ["ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN"];

/**
 * A new environment, never a copy of ours. A runner inside Claude Code carries CLAUDECODE,
 * CLAUDE_CODE_* and CLAUDE_EFFORT, which would change the child. HOME and CLAUDE_CONFIG_DIR point
 * into the sandbox, so no user settings, CLAUDE.md, plugins, skills, hooks, memory or login apply.
 * Managed settings still load.
 */
export function claudeCodeEnv(
  box: Pick<ClaudeCodeBox, "home" | "tmp">,
  parent: Record<string, string | undefined>,
) {
  const auth = authVariables.find((name) => parent[name] !== undefined && parent[name] !== "");
  const value = auth === undefined ? undefined : parent[auth];
  if (auth === undefined || value === undefined) {
    throw new Error(`set one of ${authVariables.join(", ")} for Claude Code`);
  }
  const baseUrl = parent.ANTHROPIC_BASE_URL;
  return {
    PATH: "/usr/bin:/bin",
    HOME: box.home,
    TMPDIR: box.tmp,
    CLAUDE_CONFIG_DIR: join(box.home, ".claude"),
    CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1",
    TERM: "dumb",
    ...(baseUrl === undefined || baseUrl === "" ? {} : { ANTHROPIC_BASE_URL: baseUrl }),
    [auth]: value,
  };
}

export function apiHost(parent: Record<string, string | undefined>): string {
  const baseUrl = parent.ANTHROPIC_BASE_URL;
  return baseUrl === undefined || baseUrl === "" ? "api.anthropic.com" : new URL(baseUrl).host;
}

export function claudeCodeArgs(
  box: Pick<ClaudeCodeBox, "mcpConfig">,
  model: string,
  effort: string,
  prompt: string,
): Array<string> {
  return [
    "-p",
    prompt,
    "--model",
    model,
    "--effort",
    effort,
    "--output-format",
    "stream-json",
    "--verbose",
    "--no-session-persistence",
    "--setting-sources",
    "",
    "--strict-mcp-config",
    "--mcp-config",
    box.mcpConfig,
    "--tools",
    toolSearch,
    "--disable-slash-commands",
    "--permission-mode",
    "dontAsk",
    "--allowedTools",
    `mcp__${server}`,
    toolSearch,
  ];
}

function strings(value: unknown): Array<string> {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

function records(value: unknown): Array<Fields> {
  return Array.isArray(value) ? value.map((v) => fieldsOf(v)) : [];
}

export interface Expected {
  model: string;
  cwd: string;
}

/** Claude Code's built-in plugins pass: they ship inside the binary, and no flag removes them. */
export function hermeticProblems(init: Fields, expected: Expected): Array<string> {
  const problems: Array<string> = [];
  const model = stringAt(init, "model");
  if (model !== expected.model) {
    problems.push(`model is ${model}, wanted ${expected.model}`);
  }
  const cwd = stringAt(init, "cwd");
  if (cwd !== expected.cwd) {
    problems.push(`cwd is ${cwd}, wanted ${expected.cwd}`);
  }
  const servers = records(init.get("mcp_servers"));
  const names = servers.map((s) => `${stringAt(s, "name")} (${stringAt(s, "status")})`);
  if (names.length !== 1 || names[0] !== `${server} (connected)`) {
    problems.push(`MCP servers are ${JSON.stringify(names)}, wanted only ${server}, connected`);
  }
  const tools = strings(init.get("tools"));
  const foreign = tools.filter((tool) => !tool.startsWith(toolPrefix) && tool !== toolSearch);
  if (foreign.length > 0) {
    problems.push(`tools outside our server: ${foreign.join(", ")}`);
  }
  if (!tools.some((tool) => tool.startsWith(toolPrefix))) {
    problems.push("no tool of our server is listed");
  }
  const plugins = records(init.get("plugins")).filter((p) => stringAt(p, "path") !== "builtin");
  if (plugins.length > 0) {
    problems.push(`plugins: ${plugins.map((p) => stringAt(p, "name")).join(", ")}`);
  }
  for (const key of ["slash_commands", "skills", "additional_directories"]) {
    const loaded = strings(init.get(key));
    if (loaded.length > 0) {
      problems.push(`${key}: ${loaded.join(", ")}`);
    }
  }
  const memory = fieldsOf(init.get("memory_paths"));
  if (memory.size > 0) {
    problems.push(`memory: ${JSON.stringify(Object.fromEntries(memory))}`);
  }
  const mode = stringAt(init, "permissionMode");
  if (mode !== "dontAsk") {
    problems.push(`permission mode is ${mode}, wanted dontAsk`);
  }
  const style = stringAt(init, "output_style");
  if (style !== "default") {
    problems.push(`output style is ${style}`);
  }
  return problems;
}

export function describeInit(init: Fields): string {
  const tools = strings(init.get("tools"));
  const ours = tools.filter((tool) => tool.startsWith(toolPrefix)).length;
  const others = tools.filter((tool) => !tool.startsWith(toolPrefix));
  const servers = records(init.get("mcp_servers")).map(
    (s) => `${stringAt(s, "name")} ${stringAt(s, "status")}`,
  );
  const plugins = records(init.get("plugins")).map((p) => stringAt(p, "name"));
  return [
    `Claude Code ${stringAt(init, "claude_code_version")}, model ${stringAt(init, "model")}`,
    `MCP servers [${servers.join(", ")}]`,
    `${tools.length} tools (${ours} of ours${others.length > 0 ? `, plus ${others.join(", ")}` : ""})`,
    `built-in plugins [${plugins.join(", ")}]`,
    `${strings(init.get("skills")).length} skills, ${strings(init.get("slash_commands")).length} slash commands`,
    `memory ${fieldsOf(init.get("memory_paths")).size === 0 ? "off" : "on"}`,
    `permission mode ${stringAt(init, "permissionMode")}`,
  ].join("; ");
}

function isInit(event: Fields): boolean {
  return event.get("type") === "system" && event.get("subtype") === "init";
}

export interface ClaudeCodeTrace extends AgentTrace {
  init: Fields | undefined;
  /** The tools that the init event lists. */
  tools: Array<string>;
}

/** HTTP statuses for a rate limit and for an overloaded API. */
const limitStatuses = new Set([429, 529]);

function usageTokens(usage: Fields): Tokens {
  const thinking = numberAt(fieldsOf(usage.get("output_tokens_details")), "thinking_tokens");
  return {
    input: numberAt(usage, "input_tokens"),
    // Anthropic counts thinking inside the output tokens.
    output: numberAt(usage, "output_tokens") - thinking,
    reasoning: thinking,
    cacheRead: numberAt(usage, "cache_read_input_tokens"),
    cacheWrite: numberAt(usage, "cache_creation_input_tokens"),
  };
}

/** Reads `claude -p --output-format stream-json --verbose`, which prints one event per line. */
export function parseClaudeCodeOutput(stdout: string, stderr = ""): ClaudeCodeTrace {
  const messages = new Map<string, { texts: Array<string>; usage: Fields }>();
  const modelCalls: Array<string> = [];
  const errors: Array<string> = [];
  let rateLimited = false;
  const noteText = (text: string) => {
    errors.push(text);
    rateLimited ||= mentionsLimit(text);
  };
  let init: Fields | undefined;
  let result: Fields | undefined;

  for (const line of stdout.split("\n")) {
    const event = parseLine(line);
    if (event === undefined) {
      if (line.trim() !== "") {
        noteText(line.trim());
      }
      continue;
    }
    const type = event.get("type");
    if (isInit(event)) {
      init = event;
    } else if (type === "assistant") {
      const message = fieldsOf(event.get("message"));
      const id = stringAt(message, "id");
      const entry = messages.get(id) ?? { texts: new Array<string>(), usage: new Map() };
      entry.usage = fieldsOf(message.get("usage"));
      for (const block of records(message.get("content"))) {
        if (block.get("type") === "text") {
          entry.texts.push(stringAt(block, "text"));
        } else if (block.get("type") === "tool_use") {
          modelCalls.push(stringAt(block, "name"));
        }
      }
      messages.set(id, entry);
      if (event.get("error") !== undefined) {
        errors.push(JSON.stringify(Object.fromEntries(event)));
        rateLimited ||= mentionsLimit(stringAt(event, "error"));
      }
    } else if (type === "system" && event.get("subtype") === "api_retry") {
      errors.push(JSON.stringify(Object.fromEntries(event)));
      rateLimited ||=
        limitStatuses.has(numberAt(event, "error_status")) ||
        mentionsLimit(stringAt(event, "error"));
    } else if (type === "result") {
      result = event;
    }
  }
  for (const line of stderr.split("\n")) {
    if (line.trim() !== "") {
      noteText(line.trim());
    }
  }

  const finished = result?.get("subtype") === "success" && result.get("is_error") !== true;
  if (result !== undefined && !finished) {
    const { usage: _usage, modelUsage: _modelUsage, ...rest } = Object.fromEntries(result);
    errors.push(JSON.stringify(rest));
    // A failed result's text is the error, such as "You've hit your limit · resets 3am".
    rateLimited ||=
      limitStatuses.has(numberAt(result, "api_error_status")) ||
      (result.get("is_error") === true && mentionsLimit(stringAt(result, "result"))) ||
      strings(result.get("errors")).some((text) => mentionsLimit(text));
  }
  const last = [...messages.values()].at(-1)?.texts ?? [];
  const finalText = finished && result !== undefined ? stringAt(result, "result") : last.join("\n");
  const tokens =
    result === undefined
      ? [...messages.values()]
          .map((m) => usageTokens(m.usage))
          .reduce(
            (sum, t) => ({
              input: sum.input + t.input,
              output: sum.output + t.output,
              reasoning: sum.reasoning + t.reasoning,
              cacheRead: sum.cacheRead + t.cacheRead,
              cacheWrite: sum.cacheWrite + t.cacheWrite,
            }),
            { input: 0, output: 0, reasoning: 0, cacheRead: 0, cacheWrite: 0 },
          )
      : usageTokens(fieldsOf(result.get("usage")));
  return {
    finalText: finalText.trim(),
    modelCalls,
    turns: messages.size,
    tokens,
    errors,
    finished,
    rateLimited,
    retryAfterMs: undefined,
    // runClaudeCode refuses a bad init event, so a run without one is the only unchecked run.
    checked: init !== undefined,
    init,
    tools: strings(init?.get("tools")),
  };
}

/**
 * A run whose init event shows anything beyond our server is killed as the event arrives, and
 * fails with `Refused`. The first request to the model may already have left by then.
 */
export async function runClaudeCode(
  bin: string,
  box: ClaudeCodeBox,
  options: { model: string; effort: string; prompt: string; timeoutMs: number },
  parent: Record<string, string | undefined>,
): Promise<Exit & { callLog: string; toolSearch: string }> {
  const expected = { model: options.model, cwd: box.project };
  const env = claudeCodeEnv(box, parent);
  const exit = await runChild(
    bin,
    claudeCodeArgs(box, options.model, options.effort, options.prompt),
    {
      cwd: box.project,
      env,
      timeoutMs: options.timeoutMs,
      onLine: (line) => {
        const event = parseLine(line);
        if (event === undefined || !isInit(event)) {
          return undefined;
        }
        const problems = hermeticProblems(event, expected);
        return problems.length === 0
          ? undefined
          : `Claude Code loaded more than our server: ${problems.join("; ")}`;
      },
    },
  );
  return {
    ...exit,
    callLog: await readFile(box.callLog, "utf8"),
    toolSearch: new Map(Object.entries(env)).get("ENABLE_TOOL_SEARCH") ?? "default",
  };
}

export function claudeCodeVersion(bin: string): string {
  const printed = execFileSync(bin, ["--version"], {
    encoding: "utf8",
    env: { PATH: "/usr/bin:/bin" },
  });
  return printed.trim().replace(/\s*\(Claude Code\)$/, "");
}
