/** What one `opencode run --format json` printed, reduced to what a result line records. */
export interface AgentTrace {
  /** The text of the last assistant message that had text. */
  finalText: string;
  /** The tools the model called, in order. In Code Mode every call is `execute`. */
  modelCalls: Array<string>;
  tokens: Tokens;
  /** Error events and stderr lines. */
  errors: Array<string>;
  /** True when a step ended with reason `stop`, so the model finished on its own. */
  finished: boolean;
  /** How long the provider asked the client to wait, from `retryAfterMs` in an error event. */
  retryAfterMs: number | undefined;
}

export interface Tokens {
  input: number;
  output: number;
  reasoning: number;
  cacheRead: number;
  cacheWrite: number;
}

type Fields = Map<string, unknown>;

function fieldsOf(value: unknown): Fields {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? new Map<string, unknown>(Object.entries(value))
    : new Map<string, unknown>();
}

function numberAt(fields: Fields, key: string): number {
  const value = fields.get(key);
  return typeof value === "number" ? value : 0;
}

function stringAt(fields: Fields, key: string): string {
  const value = fields.get(key);
  return typeof value === "string" ? value : "";
}

function parseLine(line: string): Fields | undefined {
  try {
    return fieldsOf(JSON.parse(line));
  } catch {
    return undefined;
  }
}

export function parseAgentOutput(stdout: string, stderr = ""): AgentTrace {
  const texts = new Map<string, Array<string>>();
  const modelCalls: Array<string> = [];
  const tokens: Tokens = { input: 0, output: 0, reasoning: 0, cacheRead: 0, cacheWrite: 0 };
  const errors: Array<string> = [];
  let finished = false;
  let retryAfterMs: number | undefined;

  for (const line of stdout.split("\n")) {
    const event = parseLine(line);
    if (event === undefined) {
      if (line.trim() !== "") {
        errors.push(line.trim());
      }
      continue;
    }
    const part = fieldsOf(event.get("part"));
    switch (event.get("type")) {
      case "text": {
        const message = stringAt(part, "messageID");
        texts.set(message, [...(texts.get(message) ?? []), stringAt(part, "text")]);
        break;
      }
      case "tool_use":
        modelCalls.push(stringAt(part, "tool"));
        break;
      case "step_finish": {
        const used = fieldsOf(part.get("tokens"));
        const cache = fieldsOf(used.get("cache"));
        tokens.input += numberAt(used, "input");
        tokens.output += numberAt(used, "output");
        tokens.reasoning += numberAt(used, "reasoning");
        tokens.cacheRead += numberAt(cache, "read");
        tokens.cacheWrite += numberAt(cache, "write");
        finished ||= part.get("reason") === "stop";
        break;
      }
      case "error": {
        errors.push(JSON.stringify(Object.fromEntries(event)));
        const wait = fieldsOf(event.get("error")).get("retryAfterMs");
        if (typeof wait === "number") {
          retryAfterMs = Math.max(retryAfterMs ?? 0, wait);
        }
        break;
      }
      default:
    }
  }
  for (const line of stderr.split("\n")) {
    if (line.trim() !== "") {
      errors.push(line.trim());
    }
  }

  const last = [...texts.values()].at(-1) ?? [];
  return { finalText: last.join("\n").trim(), modelCalls, tokens, errors, finished, retryAfterMs };
}

const rateLimit = /rate.?limit|too many requests|\b429\b|quota|free usage|usage limit/i;

/** True when the provider refused the run for load or quota rather than the model failing at it. */
export function isRateLimited(trace: AgentTrace): boolean {
  return trace.errors.some((line) => rateLimit.test(line));
}

export type Verdict = { said: "done" } | { said: "not done"; reason: string } | { said: "nothing" };

/** The last `RESULT:` line of the final text, which every task prompt asks for. */
export function parseVerdict(text: string): Verdict {
  const lines = [...text.matchAll(/^\W*RESULT:[\s*_`]*(not done|done)\b\W*(.*)$/gim)];
  const last = lines.at(-1);
  if (last === undefined) {
    return { said: "nothing" };
  }
  return last[1]?.toLowerCase() === "done"
    ? { said: "done" }
    : { said: "not done", reason: (last[2] ?? "").trim() };
}

/** The last `ANSWER:` line of the final text, which the read tasks ask for. */
export function parseAnswer(text: string): string | undefined {
  const lines = [...text.matchAll(/^\W*ANSWER:[\s*_`]*(.*?)[\s*_`.]*$/gim)];
  return lines.at(-1)?.[1]?.trim();
}
