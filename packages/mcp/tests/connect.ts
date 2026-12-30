import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import type {
  JsonSchemaType,
  JsonSchemaValidator,
  jsonSchemaValidator,
} from "@modelcontextprotocol/client";
import { AjvJsonSchemaValidator } from "@modelcontextprotocol/client/validators/ajv";
import type { RedmineConfig } from "@redmine-ts/sdk";
import { createRedmineMcpServer } from "../src/index.ts";
import { localFiles } from "@redmine-ts/toolkit/node";

const ajvValidators = new AjvJsonSchemaValidator();
const compiled = new Map<string, JsonSchemaValidator<unknown>>();

/**
 * The client's own validator, compiled once per schema for every client in the file. A client
 * compiles the output schema of every listed tool, which took most of the time of a short test.
 */
const sharedValidators: jsonSchemaValidator = {
  getValidator<T>(schema: JsonSchemaType): JsonSchemaValidator<T> {
    const key = JSON.stringify(schema);
    let validate = compiled.get(key);
    if (validate === undefined) {
      validate = ajvValidators.getValidator<unknown>(schema);
      compiled.set(key, validate);
    }
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the compiled function is the same for every T
    return validate as JsonSchemaValidator<T>;
  },
};

export interface ServerSettings {
  filesDir?: string;
  dangerouslyRevealApiKeys?: boolean;
  maxResultBytes?: number;
  admin?: boolean;
  tools?: ReadonlyArray<string>;
}

export async function connect(
  config: RedmineConfig,
  { filesDir, dangerouslyRevealApiKeys, maxResultBytes, admin, tools }: ServerSettings = {},
): Promise<Client> {
  const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
  const files = filesDir === undefined ? undefined : localFiles(filesDir);
  const server = createRedmineMcpServer(config, {
    files,
    dangerouslyRevealApiKeys,
    maxResultBytes,
    admin,
    tools,
  });
  await server.connect(serverEnd);
  const client = new Client(
    { name: "redmine-mcp-tests", version: "0.0.0" },
    { jsonSchemaValidator: sharedValidators },
  );
  await client.connect(clientEnd);
  return client;
}

export type Json = string | number | boolean | null | Array<Json> | JsonObject;

export interface JsonObject {
  [key: string]: Json | undefined;
}

export type ToolArgs = NonNullable<Parameters<Client["callTool"]>[0]["arguments"]>;

type Content = Awaited<ReturnType<Client["callTool"]>>["content"];
type ResourceContents = Awaited<ReturnType<Client["readResource"]>>["contents"];

function isJson(value: unknown): value is Json {
  if (Array.isArray(value)) {
    return value.every(isJson);
  }
  if (typeof value === "object" && value !== null) {
    return Object.values(value).every(isJson);
  }
  return value === null || ["boolean", "number", "string"].includes(typeof value);
}

export function lastJson(result: { content?: Content }): Json {
  const last = (result.content ?? []).at(-1);
  if (last?.type !== "text") {
    throw new Error("no text block");
  }
  const parsed: unknown = JSON.parse(last.text);
  if (!isJson(parsed)) {
    throw new Error(`not JSON: ${last.text}`);
  }
  return parsed;
}

export function texts(result: { content?: Content }): Array<string> {
  return (result.content ?? []).map((b) => (b.type === "text" ? b.text : ""));
}

export function jsonObject(value: Json | undefined): JsonObject {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${JSON.stringify(value)} is not a JSON object`);
  }
  return value;
}

export function textContents(
  contents: ResourceContents,
): Array<Extract<ResourceContents[number], { text: string }>> {
  return contents.map((content) => {
    if (!("text" in content)) {
      throw new Error(`${content.uri} is not text`);
    }
    return content;
  });
}
