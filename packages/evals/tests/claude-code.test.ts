import { readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import {
  apiHost,
  claudeCodeArgs,
  claudeCodeEnv,
  claudeCodeMcpConfig,
  claudeCodeSandbox,
  describeInit,
  hermeticProblems,
  parseClaudeCodeOutput,
  runClaudeCode,
} from "../src/claude-code.ts";
import { Refused } from "../src/child.ts";
import { fieldsOf } from "../src/events.ts";
import type { Fields } from "../src/events.ts";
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

  const head = trace.split("\n").slice(0, 2).join("\n");
  const listed = parseMcpLog(
    JSON.stringify({ kind: "list", tools: ["a"], readOnly: [], bytes: 1 }),
  );
  const outcome = (...events: Array<object>) =>
    classify(
      parseClaudeCodeOutput([head, ...events.map((e) => JSON.stringify(e))].join("\n")),
      listed,
      { timedOut: false },
    );
  const failed = { type: "result", subtype: "success", is_error: true, api_error_status: null };

  it("grades a finished run", () => {
    expect(classify(parseClaudeCodeOutput(trace), listed, { timedOut: false })).toBe("graded");
  });

  it("calls a run that ends on a 429 or an overload rate-limited, from the status fields", () => {
    const retry = { type: "system", subtype: "api_retry", attempt: 1, error: "unknown" };
    const parsed = parseClaudeCodeOutput(
      [
        head,
        JSON.stringify({ ...retry, error_status: 529 }),
        JSON.stringify({ ...failed, result: "API Error" }),
      ].join("\n"),
    );
    expect(parsed.finished).toBe(false);
    expect(parsed.rateLimited).toBe(true);
    expect(outcome({ ...retry, error_status: 429 }, { ...failed, result: "API Error" })).toBe(
      "rate_limited",
    );
    expect(outcome({ ...failed, api_error_status: 529, result: "API Error" })).toBe("rate_limited");
  });

  it("calls a run that hit the subscription's usage limit rate-limited", () => {
    expect(outcome({ ...failed, result: "5-hour limit reached ∙ resets 3am" })).toBe(
      "rate_limited",
    );
    expect(outcome({ ...failed, result: "You've hit your limit · resets 3am" })).toBe(
      "rate_limited",
    );
  });

  it("grades a failed run whose numbers happen to read 429 or 529", () => {
    const maxTurns = {
      ...failed,
      subtype: "error_max_turns",
      is_error: true,
      ttft_ms: 429,
      duration_ms: 529,
    };
    const parsed = parseClaudeCodeOutput([head, JSON.stringify(maxTurns)].join("\n"));
    expect(parsed.finished).toBe(false);
    expect(parsed.rateLimited).toBe(false);
    expect(outcome(maxTurns)).toBe("graded");
  });

  it("calls a run without an init event an error, since nothing checked it", () => {
    const noInit = trace
      .split("\n")
      .filter((line) => !line.includes('"subtype": "init"'))
      .join("\n");
    const parsed = parseClaudeCodeOutput(noInit);
    expect(parsed.init).toBeUndefined();
    expect(classify(parsed, listed, { timedOut: false })).toBe("error");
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
    init.set("plugins", [
      { name: "example-plugin", path: "/Users/x/.claude/plugins/example-plugin" },
    ]);
    init.set("skills", ["example-skill"]);
    init.set("slash_commands", ["review"]);
    init.set("memory_paths", { auto: "/Users/x/.claude/projects/p/memory/" });
    init.set("additional_directories", ["/Users/x/notes"]);
    init.set("permissionMode", "bypassPermissions");
    init.set("output_style", "Explanatory");
    expect(hermeticProblems(init, expected)).toEqual([
      "model is claude-sonnet-5-5, wanted claude-haiku-5-5",
      'MCP servers are ["redmine (connected)","github (connected)"], wanted only redmine, connected',
      "tools outside our server: Bash, mcp__github__search",
      "plugins: example-plugin",
      "slash_commands: review",
      "skills: example-skill",
      "additional_directories: /Users/x/notes",
      'memory: {"auto":"/Users/x/.claude/projects/p/memory/"}',
      "permission mode is bypassPermissions, wanted dontAsk",
      "output style is Explanatory",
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

describe("runClaudeCode", () => {
  const spec = { command: ["node", "cli.mjs"], url: "http://r", apiKey: "k" };
  const options = { model: "claude-haiku-5-5", effort: "low", prompt: "Hi", timeoutMs: 3000 };
  const parent = { ANTHROPIC_AUTH_TOKEN: "token-value" };

  // A stand-in for `claude` that prints an init event, then waits.
  async function fakeClaude(dir: string, init: Fields) {
    const events = join(dir, "events.jsonl");
    await writeFile(events, `${JSON.stringify(Object.fromEntries(init))}\n`);
    const bin = join(dir, "claude");
    await writeFile(bin, `#!/bin/sh\ncat '${events}'\nexec sleep 30\n`, { mode: 0o755 });
    return bin;
  }

  it("kills a run as soon as its init event shows more than our server", async () => {
    const box = await claudeCodeSandbox(spec);
    try {
      const init = new Map(initOf(trace));
      init.set("cwd", box.project);
      init.set("tools", [...parseClaudeCodeOutput(trace).tools, "Bash"]);
      const bin = await fakeClaude(box.tmp, init);
      // Longer than the test's own timeout, so the test fails unless the refusal kills the run.
      const run = runClaudeCode(bin, box, { ...options, timeoutMs: 60_000 }, parent);
      await expect(run).rejects.toBeInstanceOf(Refused);
      await expect(run).rejects.toThrow(
        "Claude Code loaded more than our server: tools outside our server: Bash",
      );
    } finally {
      await box.remove();
    }
  });

  it("lets a run with a clean init event go on", async () => {
    const box = await claudeCodeSandbox(spec);
    try {
      const init = new Map(initOf(trace));
      init.set("cwd", box.project);
      const bin = await fakeClaude(box.tmp, init);
      const out = await runClaudeCode(bin, box, options, parent);
      expect(out.timedOut).toBe(true);
      expect(parseClaudeCodeOutput(out.stdout).init?.get("cwd")).toBe(box.project);
      expect(out.toolSearch).toBe("default");
    } finally {
      await box.remove();
    }
  });
});
