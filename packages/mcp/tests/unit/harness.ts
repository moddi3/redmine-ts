import { Ajv2020 } from "ajv/dist/2020.js";
import addFormatsModule from "ajv-formats";
import type { Client } from "@modelcontextprotocol/client";
import type { RedmineConfig } from "@redmine-ts/sdk";
import { expect } from "vite-plus/test";
import { connect, texts } from "../connect.ts";
import type { ServerSettings } from "../connect.ts";

// ajv-formats is CommonJS with its plugin on `default`.
const addFormats = addFormatsModule as unknown as typeof addFormatsModule.default;

export interface Seen {
  method: string;
  url: URL;
  contentType: string | null;
  bytes: Uint8Array;
  body: unknown;
}

export type Route = (request: Seen) => Response;

export type Routes = Record<string, Route>;

export const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

export async function serve(
  routes: Readonly<Routes>,
  config: Partial<RedmineConfig> = {},
  settings?: ServerSettings,
): Promise<{ client: Client; seen: Array<Seen> }> {
  const seen: Array<Seen> = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const bytes = new Uint8Array(await request.arrayBuffer());
    const contentType = request.headers.get("content-type");
    const entry: Seen = {
      method: request.method,
      url: new URL(request.url),
      contentType,
      bytes,
      body:
        contentType === "application/json" && bytes.length > 0
          ? JSON.parse(new TextDecoder().decode(bytes))
          : undefined,
    };
    seen.push(entry);
    return routes[`${entry.method} ${entry.url.pathname}`]?.(entry) ?? json({}, 404);
  };
  const client = await connect(
    { baseUrl: "http://redmine.test", auth: { apiKey: "test-key" }, fetch, ...config },
    settings,
  );
  return { client, seen };
}

export function sent(seen: ReadonlyArray<Seen>): Array<string> {
  return seen.map(({ method, url }) => `${method} ${url.pathname}${url.search}`);
}

export async function callOk(client: Client, name: string, args: Record<string, unknown>) {
  const result = await client.callTool({ name, arguments: args });
  expect(result.isError, `${name}: ${texts(result).join("\n")}`).toBeFalsy();
  const tool = (await client.listTools()).tools.find((candidate) => candidate.name === name);
  const ajv = new Ajv2020({ strict: true, allowUnionTypes: true, allErrors: true });
  addFormats(ajv);
  const validate = ajv.compile(tool!.outputSchema!);
  expect(validate(result.structuredContent) ? [] : validate.errors, name).toEqual([]);
  return result;
}

export async function checkOutputSchemaOnce(
  client: Client,
  name: string,
  args: Record<string, unknown>,
): Promise<void> {
  await callOk(client, name, args);
}

export async function callError(client: Client, name: string, args: Record<string, unknown>) {
  const result = await client.callTool({ name, arguments: args });
  expect(result.isError, `${name} should fail`).toBe(true);
  return result;
}
