// Sits between OpenCode and the MCP server over stdio and passes every byte through unchanged. It
// appends one JSON line per tools/list answer and per tools/call to the log file, so the harness
// counts the MCP calls the same way whether the model calls tools directly or from Code Mode.
import { spawn } from "node:child_process";
import { appendFileSync } from "node:fs";
import { createInterface } from "node:readline";
import type { Readable } from "node:stream";

const [logFile, separator, command, ...args] = process.argv.slice(2);
if (logFile === undefined || separator !== "--" || command === undefined) {
  process.stderr.write("usage: node mcp-proxy.ts <log file> -- <server command...>\n");
  process.exit(2);
}
const log = logFile;

const server = spawn(command, args, { stdio: ["pipe", "pipe", "inherit"] });
process.stdin.pipe(server.stdin);
server.stdout.pipe(process.stdout);

const calls = new Map<unknown, { name: unknown; arguments: unknown }>();
const lists = new Map<unknown, unknown>();

type Entry =
  | {
      kind: "call";
      name: unknown;
      arguments: unknown;
      isError: boolean;
      at?: string;
      unanswered?: true;
    }
  | { kind: "list"; cursor: unknown; tools: Array<string>; readOnly: Array<string>; bytes: number };

function fieldsOf(value: unknown): Map<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? new Map<string, unknown>(Object.entries(value))
    : new Map<string, unknown>();
}

function write(entry: Entry) {
  appendFileSync(log, JSON.stringify(entry) + "\n");
}

function lines(stream: Readable, each: (message: Map<string, unknown>) => void) {
  createInterface({ input: stream }).on("line", (line) => {
    try {
      const parsed: unknown = JSON.parse(line);
      each(fieldsOf(parsed));
    } catch {
      // A line that is not JSON is not a protocol message.
    }
  });
}

lines(process.stdin, (message) => {
  const params = fieldsOf(message.get("params"));
  if (message.get("method") === "tools/call") {
    calls.set(message.get("id"), { name: params.get("name"), arguments: params.get("arguments") });
  } else if (message.get("method") === "tools/list") {
    lists.set(message.get("id"), params.get("cursor"));
  }
});

lines(server.stdout, (message) => {
  const id = message.get("id");
  const result = fieldsOf(message.get("result"));
  const call = calls.get(id);
  if (call !== undefined) {
    calls.delete(id);
    write({
      kind: "call",
      ...call,
      isError: message.has("error") || result.get("isError") === true,
      at: new Date().toISOString(),
    });
  } else if (lists.has(id)) {
    const cursor = lists.get(id);
    lists.delete(id);
    const raw = result.get("tools");
    const tools: Array<unknown> = Array.isArray(raw) ? raw : [];
    const entries = tools.map((tool) => fieldsOf(tool));
    write({
      kind: "list",
      cursor,
      tools: entries.map((tool) => String(tool.get("name"))),
      readOnly: entries.flatMap((tool) =>
        fieldsOf(tool.get("annotations")).get("readOnlyHint") === true
          ? [String(tool.get("name"))]
          : [],
      ),
      bytes: JSON.stringify(tools).length,
    });
  }
});

server.on("exit", (code) => {
  for (const call of calls.values()) {
    write({ kind: "call", ...call, isError: true, unanswered: true });
  }
  process.exit(code ?? 1);
});
process.stdin.on("end", () => server.stdin.end());
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => server.kill(signal));
}
