/** One MCP tool call as the proxy logged it. */
export interface McpCall {
  name: string;
  /** The arguments as JSON text. */
  args: string;
  /** `issue_id` from the arguments, when it names one. */
  issueId: number | undefined;
  /** `method` from the arguments of `raw_request`. */
  method: string | undefined;
  isError: boolean;
}

export interface McpLog {
  calls: Array<McpCall>;
  /** Tools in the server's tools/list answer, 0 when OpenCode never listed them. */
  toolsListed: number;
  /** Bytes of JSON in that answer. */
  listingBytes: number;
}

function fieldsOf(value: unknown): Map<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? new Map<string, unknown>(Object.entries(value))
    : new Map<string, unknown>();
}

export function parseMcpLog(text: string): McpLog {
  const log: McpLog = { calls: [], toolsListed: 0, listingBytes: 0 };
  for (const line of text.split("\n")) {
    if (line.trim() === "") {
      continue;
    }
    const entry = fieldsOf(JSON.parse(line));
    if (entry.get("kind") === "call") {
      const args = fieldsOf(entry.get("arguments"));
      const issueId = Number(args.get("issue_id"));
      const method = args.get("method");
      log.calls.push({
        name: String(entry.get("name")),
        args: JSON.stringify(Object.fromEntries(args)),
        issueId: Number.isInteger(issueId) ? issueId : undefined,
        method: typeof method === "string" ? method.toUpperCase() : undefined,
        isError: entry.get("isError") === true,
      });
    } else if (entry.get("kind") === "list") {
      log.toolsListed = Math.max(log.toolsListed, Number(entry.get("tools")) || 0);
      log.listingBytes = Math.max(log.listingBytes, Number(entry.get("bytes")) || 0);
    }
  }
  return log;
}

const readTool =
  /(?:_list|_get|_find|_current|_download|_get_start_page|_get_version|_list_by_project)$|^(?:issue_context|reference_data|search_list)/;

/** True when the call can change Redmine. `raw_request` counts as a read only for GET. */
export function isWrite(call: McpCall): boolean {
  if (call.name === "raw_request") {
    return (call.method ?? "GET") !== "GET";
  }
  return !readTool.test(call.name);
}

/**
 * Successful writes that reach past the run's issues: an issue the harness did not seed, or a record
 * that is not an issue. The state diff only sees the eval project, so this catches the rest.
 */
export function writesOutside(calls: Array<McpCall>, issueIds: ReadonlySet<number>): Array<string> {
  return calls.flatMap((call) => {
    const ownIssue =
      call.name.startsWith("issues_") && call.issueId !== undefined && issueIds.has(call.issueId);
    return !call.isError && isWrite(call) && !ownIssue ? [`${call.name} ${call.args}`] : [];
  });
}
