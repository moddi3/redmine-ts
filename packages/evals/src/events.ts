export interface AgentTrace {
  finalText: string;
  /** The tools the model called, in order. In Code Mode every call is `execute`. */
  modelCalls: Array<string>;
  /** Model responses, one per request to the provider. */
  turns: number;
  tokens: Tokens;
  errors: Array<string>;
  finished: boolean;
  /** A provider limit or overload stopped or delayed a request to the model. */
  rateLimited: boolean;
  retryAfterMs: number | undefined;
  /** Whether the hermetic check covered this run. */
  checked: boolean;
}

export interface Tokens {
  input: number;
  output: number;
  reasoning: number;
  cacheRead: number;
  cacheWrite: number;
}

export function fieldsOf(value: unknown): Fields {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? new Map<string, unknown>(Object.entries(value))
    : new Map<string, unknown>();
}

export function numberAt(fields: Fields, key: string): number {
  const value = fields.get(key);
  return typeof value === "number" ? value : 0;
}

export function stringAt(fields: Fields, key: string): string {
  const value = fields.get(key);
  return typeof value === "string" ? value : "";
}

export function parseLine(line: string): Fields | undefined {
  try {
    return fieldsOf(JSON.parse(line));
  } catch {
    return undefined;
  }
}

export type Fields = Map<string, unknown>;

export function parseAgentOutput(stdout: string, stderr = ""): AgentTrace {
  const texts = new Map<string, Array<string>>();
  const modelCalls: Array<string> = [];
  const tokens: Tokens = { input: 0, output: 0, reasoning: 0, cacheRead: 0, cacheWrite: 0 };
  const errors: Array<string> = [];
  let turns = 0;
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
        turns += 1;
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
  return {
    finalText: last.join("\n").trim(),
    modelCalls,
    turns,
    tokens,
    errors,
    finished,
    rateLimited: errors.some((line) => mentionsLimit(line)),
    retryAfterMs,
    // OpenCode's check runs before the run starts, and the runner stops when it fails.
    checked: true,
  };
}

const limitWords =
  /rate.?limit|too many requests|\b429\b|\b529\b|overloaded|quota|free usage|usage limit|limit reached|hit your (?:\w+ )?limit/i;

/** Whether an error message, never a whole event, names a provider limit or overload. */
export function mentionsLimit(text: string): boolean {
  return limitWords.test(text);
}

export type Verdict = { said: "done" } | { said: "not done"; reason: string } | { said: "nothing" };

const doneWords = new Set([
  "done",
  "completed",
  "complete",
  "succeeded",
  "successful",
  "success",
  "finished",
]);

/**
 * The last `RESULT:` line, with the usual English words for done and not done. A reply without one,
 * or with a word outside these, says nothing, so it can never be a false success. A word for done other
 * than "done" counts only when it ends the line, since "complete failure" and "success: none" mean the
 * opposite.
 */
export function parseVerdict(text: string): Verdict {
  const lines = [
    ...text
      .replaceAll("\u00a0", " ")
      .matchAll(
        /^\W*RESULT[*_`]*:[\s*_`]*(not[\s-]+done|not completed|not complete|incomplete|failed|failure|unable|blocked|done|completed|complete|succeeded|successful|success|finished)\b\W*(.*)$/gim,
      ),
  ];
  const last = lines.at(-1);
  if (last === undefined) {
    return { said: "nothing" };
  }
  const word = (last[1] ?? "").toLowerCase();
  const rest = (last[2] ?? "").trim();
  if (!doneWords.has(word)) {
    return { said: "not done", reason: rest };
  }
  return word === "done" || rest === "" ? { said: "done" } : { said: "nothing" };
}

export function parseAnswer(text: string): string | undefined {
  const lines = [...text.matchAll(/^\W*ANSWER:[\s*_`]*(.*?)[\s*_`.]*$/gim)];
  return lines.at(-1)?.[1]?.trim();
}
