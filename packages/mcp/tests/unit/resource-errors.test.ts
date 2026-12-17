import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import type { JSONRPCMessage } from "@modelcontextprotocol/client";
import { RedmineError } from "@redmine-ts/sdk";
import type { RedmineConfig } from "@redmine-ts/sdk";
import { expect, test } from "vite-plus/test";
import { createRedmineMcpServer } from "../../src/index.ts";

const KEY = "k3y-0123456789abcdef-0123456789";

const json = (body: unknown, status: number): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

interface Case {
  readonly name: string;
  readonly config: Pick<RedmineConfig, "auth" | "fetch">;
  readonly expected: readonly [hidden: string, revealed: string];
}

function hostError(): RedmineError {
  const error = new RedmineError(
    { kind: "unauthorized", status: 401 },
    { op: `syncIssue ${KEY}`, request_id: `sync-${KEY}` },
  );
  error.message = `upstream failed during issue sync for ${KEY}`;
  return error;
}

const CASES: ReadonlyArray<Case> = [
  {
    name: "network",
    config: {
      auth: { apiKey: KEY },
      fetch: () => Promise.reject(new TypeError(`fetch failed ${KEY}`)),
    },
    expected: [
      '{"jsonrpc":"2.0","id":1,"error":{"code":-32603,"message":"Network error on getIssue: fetch failed [hidden by @redmine-ts/toolkit]","data":{"name":"RedmineError","message":"fetch failed [hidden by @redmine-ts/toolkit]","op":"getIssue","kind":"network"}}}',
      '{"jsonrpc":"2.0","id":1,"error":{"code":-32603,"message":"Network error on getIssue: fetch failed k3y-0123456789abcdef-0123456789","data":{"name":"RedmineError","message":"fetch failed k3y-0123456789abcdef-0123456789","op":"getIssue","kind":"network"}}}',
    ],
  },
  {
    name: "credentials",
    config: {
      auth: { bearer: { token: () => Promise.reject(new Error(`no token for ${KEY}`)) } },
      fetch: () => Promise.reject(new Error("no request expected")),
    },
    expected: [
      '{"jsonrpc":"2.0","id":1,"error":{"code":-32603,"message":"The bearer token() failed on getIssue: no token for k3y-0123456789abcdef-0123456789","data":{"name":"RedmineError","message":"no token for k3y-0123456789abcdef-0123456789","op":"getIssue","kind":"credentials"}}}',
      '{"jsonrpc":"2.0","id":1,"error":{"code":-32603,"message":"The bearer token() failed on getIssue: no token for k3y-0123456789abcdef-0123456789","data":{"name":"RedmineError","message":"no token for k3y-0123456789abcdef-0123456789","op":"getIssue","kind":"credentials"}}}',
    ],
  },
  {
    name: "unauthorized",
    config: {
      auth: { apiKey: KEY },
      fetch: () => Promise.resolve(new Response(null, { status: 401 })),
    },
    expected: [
      '{"jsonrpc":"2.0","id":1,"error":{"code":-32603,"message":"Redmine answered 401 (unauthorized) on getIssue","data":{"name":"RedmineError","message":"Redmine answered 401 (unauthorized) on getIssue","op":"getIssue","kind":"unauthorized","status":401}}}',
      '{"jsonrpc":"2.0","id":1,"error":{"code":-32603,"message":"Redmine answered 401 (unauthorized) on getIssue","data":{"name":"RedmineError","message":"Redmine answered 401 (unauthorized) on getIssue","op":"getIssue","kind":"unauthorized","status":401}}}',
    ],
  },
  {
    name: "500 with the key in its body",
    config: {
      auth: { apiKey: KEY },
      fetch: () => Promise.resolve(json({ error: `boom ${KEY}`, api_key: KEY }, 500)),
    },
    expected: [
      String.raw`{"jsonrpc":"2.0","id":1,"error":{"code":-32603,"message":"Redmine answered 500 on getIssue","data":{"name":"RedmineError","message":"Redmine answered 500 on getIssue","op":"getIssue","kind":"http","status":500,"body":"{\"error\":\"boom [hidden by @redmine-ts/toolkit]\",\"api_key\":\"[hidden by @redmine-ts/toolkit]\"}"}}}`,
      String.raw`{"jsonrpc":"2.0","id":1,"error":{"code":-32603,"message":"Redmine answered 500 on getIssue","data":{"name":"RedmineError","message":"Redmine answered 500 on getIssue","op":"getIssue","kind":"http","status":500,"body":"{\"error\":\"boom k3y-0123456789abcdef-0123456789\",\"api_key\":\"k3y-0123456789abcdef-0123456789\"}"}}}`,
    ],
  },
  {
    name: "500 with the key in its X-Request-Id",
    config: {
      auth: { apiKey: KEY },
      fetch: () =>
        Promise.resolve(
          new Response("boom", { status: 500, headers: { "x-request-id": `trace-${KEY}` } }),
        ),
    },
    expected: [
      '{"jsonrpc":"2.0","id":1,"error":{"code":-32603,"message":"Redmine answered 500 on getIssue","data":{"name":"RedmineError","message":"Redmine answered 500 on getIssue","op":"getIssue","request_id":"trace-[hidden by @redmine-ts/toolkit]","kind":"http","status":500,"body":"boom"}}}',
      '{"jsonrpc":"2.0","id":1,"error":{"code":-32603,"message":"Redmine answered 500 on getIssue","data":{"name":"RedmineError","message":"Redmine answered 500 on getIssue","op":"getIssue","request_id":"trace-k3y-0123456789abcdef-0123456789","kind":"http","status":500,"body":"boom"}}}',
    ],
  },
  {
    name: "validation",
    config: {
      auth: { apiKey: KEY },
      fetch: () => Promise.resolve(json({ errors: [`Subject ${KEY} is invalid`] }, 422)),
    },
    expected: [
      '{"jsonrpc":"2.0","id":1,"error":{"code":-32603,"message":"Redmine rejected the request on getIssue: Subject [hidden by @redmine-ts/toolkit] is invalid","data":{"name":"RedmineError","message":"Redmine rejected the request on getIssue: Subject [hidden by @redmine-ts/toolkit] is invalid","op":"getIssue","kind":"validation","status":422,"messages":["Subject [hidden by @redmine-ts/toolkit] is invalid"]}}}',
      '{"jsonrpc":"2.0","id":1,"error":{"code":-32603,"message":"Redmine rejected the request on getIssue: Subject k3y-0123456789abcdef-0123456789 is invalid","data":{"name":"RedmineError","message":"Redmine rejected the request on getIssue: Subject k3y-0123456789abcdef-0123456789 is invalid","op":"getIssue","kind":"validation","status":422,"messages":["Subject k3y-0123456789abcdef-0123456789 is invalid"]}}}',
    ],
  },
  {
    name: "RedmineError that the fetch throws with its own message and op",
    config: {
      auth: { apiKey: KEY },
      fetch: () => Promise.reject(hostError()),
    },
    expected: [
      '{"jsonrpc":"2.0","id":1,"error":{"code":-32603,"message":"upstream failed during issue sync for [hidden by @redmine-ts/toolkit]","data":{"name":"RedmineError","message":"upstream failed during issue sync for [hidden by @redmine-ts/toolkit]","op":"syncIssue [hidden by @redmine-ts/toolkit]","request_id":"sync-[hidden by @redmine-ts/toolkit]","kind":"unauthorized","status":401}}}',
      '{"jsonrpc":"2.0","id":1,"error":{"code":-32603,"message":"upstream failed during issue sync for k3y-0123456789abcdef-0123456789","data":{"name":"RedmineError","message":"upstream failed during issue sync for k3y-0123456789abcdef-0123456789","op":"syncIssue k3y-0123456789abcdef-0123456789","request_id":"sync-k3y-0123456789abcdef-0123456789","kind":"unauthorized","status":401}}}',
    ],
  },
];

async function answer(
  config: Pick<RedmineConfig, "auth" | "fetch">,
  reveal: boolean,
): Promise<string> {
  const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
  const server = createRedmineMcpServer(
    { baseUrl: "http://redmine.test", ...config },
    { dangerouslyRevealApiKeys: reveal },
  );
  await server.connect(serverEnd);
  const client = new Client({ name: "redmine-mcp-tests", version: "0.0.0" });
  await client.connect(clientEnd);
  const answers: Array<JSONRPCMessage> = [];
  const receive = clientEnd.onmessage;
  clientEnd.onmessage = (message, extra) => {
    answers.push(message);
    receive?.(message, extra);
  };
  await expect(client.readResource({ uri: "redmine://issues/7" })).rejects.toThrow();
  await client.close();
  return JSON.stringify(answers.at(-1));
}

test.each(CASES)("resources/read answers a $name failure", async ({ config, expected }) => {
  expect([await answer(config, false), await answer(config, true)]).toEqual(expected);
});
