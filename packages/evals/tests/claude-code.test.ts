import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import {
  apiHost,
  claudeCodeArgs,
  claudeCodeEnv,
  claudeCodeMcpConfig,
  describeInit,
  hermeticProblems,
  parseClaudeCodeOutput,
} from "../src/claude-code.ts";
import { fieldsOf, isRateLimited } from "../src/events.ts";
import { classify } from "../src/judge.ts";
import { parseMcpLog } from "../src/calls.ts";

// `claude -p --output-format stream-json --verbose` from Claude Code 2.1.351 with
// claude-haiku-5-5 at low effort, asked "Who am I in Redmine?", with thinking signatures trimmed.
const trace = readFileSync(resolve(import.meta.dirname, "fixtures/claude-code-run.jsonl"), "utf8");
const cwd = "/private/tmp/cc-probe/run2/project";

function initOf(text: string) {
  const init = parseClaudeCodeOutput(text).init;
  if (init === undefined) {
    throw new Error("no init event");
  }
  return init;
}

describe("parseClaudeCodeOutput", () => {
  it("reads the final text, the tool calls, the turns and the tokens", () => {
    const parsed = parseClaudeCodeOutput(trace);
    expect(parsed.finalText).toBe("Sam Rivera");
    expect(parsed.modelCalls).toEqual(["mcp__redmine__my_account_get"]);
    expect(parsed.turns).toBe(2);
    expect(parsed.tokens).toEqual({
      input: 4,
      output: 45,
      reasoning: 51,
      cacheRead: 6779,
      cacheWrite: 6953,
    });
    expect(parsed.finished).toBe(true);
    expect(parsed.errors).toEqual([]);
    expect(parsed.tools).toHaveLength(85);
  });

  it("calls a run that ends on a 429 or an overload rate-limited", () => {
    const head = trace.split("\n").slice(0, 2).join("\n");
    const overloaded = [
      head,
      JSON.stringify({
        type: "system",
        subtype: "api_retry",
        attempt: 1,
        error_status: 529,
        error: "overloaded",
      }),
      JSON.stringify({
        type: "result",
        subtype: "success",
        is_error: true,
        result: "API Error: Repeated 529 Overloaded errors",
      }),
    ].join("\n");
    const parsed = parseClaudeCodeOutput(overloaded);
    expect(parsed.finished).toBe(false);
    expect(isRateLimited(parsed)).toBe(true);
    const listed = parseMcpLog(
      JSON.stringify({ kind: "list", tools: ["a"], readOnly: [], bytes: 1 }),
    );
    expect(classify(parsed, listed, false)).toBe("rate_limited");
    expect(classify(parseClaudeCodeOutput(trace), listed, false)).toBe("graded");
  });
});

describe("hermeticProblems", () => {
  const expected = { model: "claude-haiku-5-5", cwd };

  it("passes the real run, which loaded only our server and Claude Code's built-ins", () => {
    const init = initOf(trace);
    expect(hermeticProblems(init, expected)).toEqual([]);
    expect(describeInit(init)).toContain(
      "MCP servers [redmine connected]; 85 tools (84 of ours, plus ToolSearch)",
    );
  });

  it("refuses a run that loaded anything else", () => {
    const init = new Map(initOf(trace));
    init.set("model", "claude-sonnet-5-5");
    init.set("tools", [...parseClaudeCodeOutput(trace).tools, "Bash", "mcp__github__search"]);
    init.set("mcp_servers", [
      { name: "redmine", status: "connected" },
      { name: "github", status: "connected" },
    ]);
    init.set("plugins", [{ name: "pstack", path: "/Users/x/.claude/plugins/pstack" }]);
    init.set("skills", ["deslop"]);
    init.set("slash_commands", ["review"]);
    init.set("memory_paths", { auto: "/Users/x/.claude/projects/p/memory/" });
    init.set("permissionMode", "bypassPermissions");
    expect(hermeticProblems(init, expected)).toEqual([
      "model is claude-sonnet-5-5, wanted claude-haiku-5-5",
      'MCP servers are ["redmine (connected)","github (connected)"], wanted only redmine, connected',
      "tools outside our server: Bash, mcp__github__search",
      "plugins: pstack",
      "slash_commands: review",
      "skills: deslop",
      'memory: {"auto":"/Users/x/.claude/projects/p/memory/"}',
      "permission mode is bypassPermissions, wanted dontAsk",
    ]);
  });

  it("refuses a run in another directory or with our server down", () => {
    const init = new Map(initOf(trace));
    init.set("mcp_servers", [{ name: "redmine", status: "failed" }]);
    init.set("tools", ["ToolSearch"]);
    expect(hermeticProblems(init, { ...expected, cwd: "/elsewhere" })).toEqual([
      `cwd is ${cwd}, wanted /elsewhere`,
      'MCP servers are ["redmine (failed)"], wanted only redmine, connected',
      "no tool of our server is listed",
    ]);
  });
});

describe("claudeCodeEnv", () => {
  const box = { home: "/sb/home", tmp: "/sb/tmp" };
  // What a runner inside a Claude Code session inherits.
  const parent = {
    PATH: "/opt/homebrew/bin:/usr/bin",
    HOME: "/Users/x",
    CLAUDECODE: "1",
    CLAUDE_CODE_ENTRYPOINT: "cli",
    CLAUDE_CODE_EXPERIMENTAL_CODE_MODE: "1",
    CLAUDE_EFFORT: "high",
    CLAUDE_AGENT_SDK_VERSION: "1.0.0",
    ANTHROPIC_BASE_URL: "https://proxy.example.com/v1",
    ANTHROPIC_AUTH_TOKEN: "token-value",
    ANTHROPIC_API_KEY: "key-value",
  };

  it("builds the child's environment from scratch, with one auth variable", () => {
    expect(claudeCodeEnv(box, parent)).toEqual({
      PATH: "/usr/bin:/bin",
      HOME: "/sb/home",
      TMPDIR: "/sb/tmp",
      CLAUDE_CONFIG_DIR: "/sb/home/.claude",
      CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1",
      TERM: "dumb",
      ANTHROPIC_BASE_URL: "https://proxy.example.com/v1",
      ANTHROPIC_AUTH_TOKEN: "token-value",
    });
    expect(claudeCodeEnv(box, { ANTHROPIC_API_KEY: "k" })).toMatchObject({
      ANTHROPIC_API_KEY: "k",
    });
  });

  it("refuses to run without an auth variable", () => {
    expect(() => claudeCodeEnv(box, { HOME: "/Users/x" })).toThrow("set one of");
  });

  it("names the host that serves the model, never the token", () => {
    expect(apiHost(parent)).toBe("proxy.example.com");
    expect(apiHost({})).toBe("api.anthropic.com");
  });
});

describe("claudeCodeArgs", () => {
  it("loads only our MCP config, no settings, no built-in tool but tool search", () => {
    const args = claudeCodeArgs({ mcpConfig: "/sb/mcp.json" }, "claude-haiku-5-5", "low", "Hi");
    const flag = (name: string) => args[args.indexOf(name) + 1];
    expect(flag("--model")).toBe("claude-haiku-5-5");
    expect(flag("--effort")).toBe("low");
    expect(flag("--setting-sources")).toBe("");
    expect(flag("--mcp-config")).toBe("/sb/mcp.json");
    expect(flag("--tools")).toBe("ToolSearch");
    expect(flag("--permission-mode")).toBe("dontAsk");
    expect(args).toContain("--strict-mcp-config");
    expect(args).toContain("--disable-slash-commands");
    expect(args.slice(args.indexOf("--allowedTools") + 1)).toEqual(["mcp__redmine", "ToolSearch"]);
  });

  it("puts the proxy between Claude Code and the server", () => {
    const config = claudeCodeMcpConfig(
      { command: ["node", "cli.mjs"], url: "http://r", apiKey: "k" },
      "/sb/calls.jsonl",
    );
    const redmine = fieldsOf(fieldsOf(config.mcpServers).get("redmine"));
    expect(redmine.get("args")).toEqual([
      expect.stringMatching(/mcp-proxy\.ts$/),
      "/sb/calls.jsonl",
      "--",
      "node",
      "cli.mjs",
    ]);
    expect(redmine.get("env")).toEqual({ REDMINE_URL: "http://r", REDMINE_API_KEY: "k" });
  });
});
