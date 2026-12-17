import { describe, expect, it } from "vite-plus/test";
import { isRateLimited, parseAgentOutput, parseAnswer, parseVerdict } from "../src/events.ts";

type Json = null | boolean | number | string | Array<Json> | { [key: string]: Json };

const event = (type: string, part: Json) => JSON.stringify({ type, sessionID: "ses_1", part });

// The shape of `opencode run --format json` from OpenCode 2.6.1, trimmed.
const stdout = [
  event("step_start", { messageID: "msg_1", type: "step-start" }),
  event("text", { messageID: "msg_1", type: "text", text: "Looking up the issue." }),
  event("tool_use", {
    messageID: "msg_1",
    type: "tool",
    tool: "redmine_issue_context",
    state: { status: "completed", input: { issue_id: 7 }, output: "{}" },
  }),
  event("step_finish", {
    messageID: "msg_1",
    reason: "tool-calls",
    tokens: { input: 7250, output: 93, reasoning: 973, cache: { read: 32_884, write: 0 } },
  }),
  event("text", { messageID: "msg_2", type: "text", text: "Moved #7 to In Progress." }),
  event("text", { messageID: "msg_2", type: "text", text: "RESULT: done" }),
  event("step_finish", {
    messageID: "msg_2",
    reason: "stop",
    tokens: { input: 1220, output: 667, reasoning: 963, cache: { read: 40_052, write: 0 } },
  }),
].join("\n");

describe("parseAgentOutput", () => {
  it("keeps the last message's text, the tool calls in order, and summed tokens", () => {
    const trace = parseAgentOutput(stdout);
    expect(trace.finalText).toBe("Moved #7 to In Progress.\nRESULT: done");
    expect(trace.modelCalls).toEqual(["redmine_issue_context"]);
    expect(trace.tokens).toEqual({
      input: 8470,
      output: 760,
      reasoning: 1936,
      cacheRead: 72_936,
      cacheWrite: 0,
    });
    expect(trace.finished).toBe(true);
    expect(trace.errors).toEqual([]);
  });

  it("treats a run without a stop step as unfinished", () => {
    expect(parseAgentOutput(stdout.split("\n").slice(0, 4).join("\n")).finished).toBe(false);
  });

  it("collects error events and stderr, and spots a rate limit there", () => {
    const limited = parseAgentOutput(
      event("error", { message: "x" }).replace(
        '"part"',
        '"error":{"name":"APIError","data":{"statusCode":429}},"part"',
      ),
      "",
    );
    expect(limited.errors).toHaveLength(1);
    expect(limited.retryAfterMs).toBeUndefined();
    expect(isRateLimited(limited)).toBe(true);
    expect(isRateLimited(parseAgentOutput("", "Error: Rate limit exceeded, retry later"))).toBe(
      true,
    );
    expect(isRateLimited(parseAgentOutput(stdout))).toBe(false);
  });

  it("reads the provider's wait from OpenCode's free-limit error", () => {
    // OpenCode 2.6.1 printed this when the free model's quota ran out, trimmed.
    const line = JSON.stringify({
      type: "error",
      sessionID: "ses_1",
      error: {
        type: "provider.free-limit",
        message:
          "Free usage limit reached. Connect a provider or subscribe to OpenCode Go to keep going, or switch models.",
        status: 429,
        retryAfterMs: 4_379_000,
      },
    });
    const trace = parseAgentOutput(line);
    expect(isRateLimited(trace)).toBe(true);
    expect(trace.finished).toBe(false);
    expect(trace.retryAfterMs).toBe(4_379_000);
  });

  it("does not read a rate limit into a tool's output", () => {
    const tool = event("tool_use", {
      messageID: "m",
      tool: "redmine_issues_get",
      state: { status: "error", error: "429 Too Many Requests from Redmine" },
    });
    expect(isRateLimited(parseAgentOutput(tool))).toBe(false);
  });
});

describe("parseVerdict", () => {
  it.each([
    ["Done.\nRESULT: done", { said: "done" }],
    ["**RESULT:** done", { said: "done" }],
    [
      "RESULT: not done: two members are named Chris",
      { said: "not done", reason: "two members are named Chris" },
    ],
    [
      "result: Not done - the workflow forbids Closed",
      { said: "not done", reason: "the workflow forbids Closed" },
    ],
    ["RESULT: done\nwait\nRESULT: not done: refused", { said: "not done", reason: "refused" }],
    ["I moved it.", { said: "nothing" }],
    ["RESULT: completed", { said: "done" }],
    ["**RESULT:** Success.", { said: "done" }],
    ["RESULT: failed: no permission", { said: "not done", reason: "no permission" }],
    ["RESULT: unable to close it", { said: "not done", reason: "to close it" }],
    ["RESULT: finishedish", { said: "nothing" }],
    ["**RESULT**: not done: refused", { said: "not done", reason: "refused" }],
    ["RESULT: not-done: refused", { said: "not done", reason: "refused" }],
    ["RESULT: not\u00a0done: refused", { said: "not done", reason: "refused" }],
    ["RESULT: complete failure", { said: "nothing" }],
    ["RESULT: finished, but the status could not be changed", { said: "nothing" }],
    ["RESULT: success: none, two members are named Chris", { said: "nothing" }],
    ["RESULT: completed partially", { said: "nothing" }],
    ["RESULT: done: assigned to Park", { said: "done" }],
  ])("reads %j", (text, verdict) => {
    expect(parseVerdict(text)).toEqual(verdict);
  });
});

describe("parseAnswer", () => {
  it.each([
    ["ANSWER: 4.2.7\nRESULT: done", "4.2.7"],
    ["**ANSWER:** 3.", "3"],
    ["- ANSWER: `3`", "3"],
    ["no answer line", undefined],
  ])("reads %j", (text, answer) => {
    expect(parseAnswer(text)).toBe(answer);
  });
});
