import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import type { JSONRPCMessage } from "@modelcontextprotocol/client";
import { expect, test } from "vite-plus/test";
import { createRedmineMcpServer } from "../../src/index.ts";

test("answers a tool name it does not know with InvalidParams", async () => {
  const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
  const server = createRedmineMcpServer({
    baseUrl: "http://redmine.test",
    auth: { apiKey: "test-key" },
    fetch: () => Promise.reject(new Error("no request expected")),
  });
  await server.connect(serverEnd);
  const client = new Client({ name: "redmine-mcp-tests", version: "0.0.0" });
  await client.connect(clientEnd);
  const answers: Array<JSONRPCMessage> = [];
  const receive = clientEnd.onmessage;
  clientEnd.onmessage = (message, extra) => {
    answers.push(message);
    receive?.(message, extra);
  };
  await expect(client.callTool({ name: "issues_fly", arguments: {} })).rejects.toThrow();
  expect(JSON.stringify(answers.at(-1))).toBe(
    '{"jsonrpc":"2.0","id":1,"error":{"code":-32602,"message":"Unknown tool: issues_fly"}}',
  );
});
