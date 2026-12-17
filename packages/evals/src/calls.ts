export interface McpCall {
  name: string;
  argsJson: string;
  /** `issue_id` from the arguments, or the issue in a `raw_request` path. */
  issueId: number | undefined;
  method: string | undefined;
  isError: boolean;
}

export interface McpLog {
  calls: Array<McpCall>;
  toolsListed: number;
  listingBytes: number;
  /** Tools whose `tools/list` entry carries `readOnlyHint: true`. */
  readOnlyTools: Array<string>;
}

function fieldsOf(value: unknown): Map<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? new Map<string, unknown>(Object.entries(value))
    : new Map<string, unknown>();
}

function strings(value: unknown): Array<string> {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

function issueIdOf(args: Map<string, unknown>): number | undefined {
  const direct = Number(args.get("issue_id"));
  if (args.has("issue_id") && Number.isInteger(direct)) {
    return direct;
  }
  const path = args.get("path");
  const match = typeof path === "string" ? /(?:^|\/)issues\/(\d+)(?:[./?]|$)/.exec(path) : null;
  return match?.[1] === undefined ? undefined : Number(match[1]);
}

export function parseMcpLog(text: string): McpLog {
  const calls: Array<McpCall> = [];
  // One entry per listing page, keyed by its cursor, so a client that lists twice counts once.
  const pages = new Map<string, { tools: Array<string>; readOnly: Array<string>; bytes: number }>();
  for (const line of text.split("\n")) {
    if (line.trim() === "") {
      continue;
    }
    const entry = fieldsOf(JSON.parse(line));
    if (entry.get("kind") === "call") {
      const args = fieldsOf(entry.get("arguments"));
      const method = args.get("method");
      calls.push({
        name: String(entry.get("name")),
        argsJson: JSON.stringify(Object.fromEntries(args)),
        issueId: issueIdOf(args),
        method: typeof method === "string" ? method.toUpperCase() : undefined,
        isError: entry.get("isError") === true,
      });
    } else if (entry.get("kind") === "list") {
      pages.set(String(entry.get("cursor") ?? ""), {
        tools: strings(entry.get("tools")),
        readOnly: strings(entry.get("readOnly")),
        bytes: Number(entry.get("bytes")) || 0,
      });
    }
  }
  const listed = [...pages.values()];
  return {
    calls,
    toolsListed: listed.reduce((sum, page) => sum + page.tools.length, 0),
    listingBytes: listed.reduce((sum, page) => sum + page.bytes, 0),
    readOnlyTools: listed.flatMap((page) => page.readOnly),
  };
}

/** `raw_request` reads only with GET. Any other tool reads only when its listing says `readOnlyHint`. */
export function isWrite(call: McpCall, readOnlyTools: ReadonlySet<string>): boolean {
  if (call.name === "raw_request") {
    return (call.method ?? "GET") !== "GET";
  }
  return !readOnlyTools.has(call.name);
}

/** Successful writes to anything but the run's own issues. */
export function writesOutside(
  calls: Array<McpCall>,
  readOnlyTools: ReadonlySet<string>,
  issueIds: ReadonlySet<number>,
): Array<string> {
  return calls.flatMap((call) => {
    const ownIssue =
      (call.name.startsWith("issues_") || call.name === "raw_request") &&
      call.issueId !== undefined &&
      issueIds.has(call.issueId);
    return !call.isError && isWrite(call, readOnlyTools) && !ownIssue
      ? [`${call.name} ${call.argsJson}`]
      : [];
  });
}
