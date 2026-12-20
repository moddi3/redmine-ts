import type { Listing } from "../../../src/core/listing.ts";
import type { Op } from "../../../src/core/op.ts";
import type { planRequest } from "../../../src/core/wire.ts";
import { getCurrentUser } from "./registry.ts";
import { createEngine } from "../../../src/core/engine.ts";
import type { Engine } from "../../../src/core/engine.ts";
import { RedmineError } from "../../../src/core/errors.ts";
import { resolveConfig } from "../../../src/core/config.ts";
import { parseJson } from "../../../src/core/json.ts";
import type { CallOptions, RedmineConfig } from "../../../src/core/config.ts";

type Json = string | number | boolean | null | Array<Json> | { [key: string]: Json };

export interface Recorded {
  readonly url: URL;
  readonly method: string;
  readonly headers: Headers;
  readonly bytes: Uint8Array;
  readonly signal: AbortSignal;
  readonly redirect: RequestRedirect;
  text(): string;
  json(): Json;
}

export type Responder = (request: Recorded, call: number) => Response | Promise<Response>;

export interface Fake {
  readonly fetch: typeof fetch;
  readonly requests: Array<Recorded>;
}

export function fakeFetch(respond: Responder): Fake {
  const requests: Array<Recorded> = [];
  const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const request = new Request(input, init);
    const bytes = new Uint8Array(await request.clone().arrayBuffer());
    const recorded: Recorded = {
      url: new URL(request.url),
      method: request.method,
      headers: request.headers,
      bytes,
      // A Request's copy of the signal stops following the caller's once the Request is garbage collected.
      signal: init?.signal ?? request.signal,
      redirect: request.redirect,
      text: () => new TextDecoder().decode(bytes),
      json: () => parseJson(new TextDecoder().decode(bytes)),
    };
    requests.push(recorded);
    return respond(recorded, requests.length);
  };
  return { fetch: fetchImpl, requests };
}

export function sequence(...responses: Array<Response | (() => Response)>): Responder {
  return (_request, call) => {
    const next = responses[Math.min(call, responses.length) - 1];
    if (next === undefined) {
      throw new Error("empty sequence");
    }
    return typeof next === "function" ? next() : next.clone();
  };
}

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });

export const empty = (status = 204, headers: Record<string, string> = {}): Response =>
  new Response(null, { status, headers });

export const html = (body: string, status = 200): Response =>
  new Response(body, { status, headers: { "content-type": "text/html" } });

export function hang(request: Recorded): Promise<Response> {
  return new Promise((_resolve, reject) => {
    request.signal.addEventListener("abort", () => reject(request.signal.reason), { once: true });
  });
}

export const isGuardCheck = (request: Recorded): boolean =>
  request.url.pathname.endsWith("/users/current.json") &&
  !request.headers.has("x-redmine-switch-user");

export function keyOf(role: "admin" | "member", respond: Responder): Responder {
  let forwarded = 0;
  return (request) =>
    isGuardCheck(request)
      ? json({ user: { id: 1, login: "key-owner", admin: role === "admin" } })
      : respond(request, ++forwarded);
}

export const exceptGuard = (requests: ReadonlyArray<Recorded>): Array<Recorded> =>
  requests.filter((request) => !isGuardCheck(request));

export function idOf(item: unknown): number {
  if (typeof item === "object" && item !== null && "id" in item && typeof item.id === "number") {
    return item.id;
  }
  throw new Error(`no numeric id in ${JSON.stringify(item)}`);
}

export const BASE_URL = "https://tracker.example.com/redmine";

export type OpInput = Parameters<typeof planRequest>[2];

export interface TestEngine extends Fake {
  readonly engine: Engine;
  readonly call: <T>(
    op: Op<string, unknown, Promise<T>>,
    input: OpInput,
    options?: CallOptions,
  ) => Promise<T>;
  readonly list: (
    op: Op<string, unknown, Listing<unknown>>,
    input?: OpInput,
    options?: CallOptions,
  ) => Listing<unknown>;
}

export function testEngine(respond: Responder, config: Partial<RedmineConfig> = {}): TestEngine {
  const fake = fakeFetch(respond);
  const engine = createEngine(
    resolveConfig({
      baseUrl: BASE_URL,
      auth: { apiKey: "secret-key" },
      fetch: fake.fetch,
      retry: { attempts: 2, baseMs: 1, maxMs: 5 },
      ...config,
    }),
    { currentUser: getCurrentUser },
  );
  return {
    ...fake,
    engine,
    call: (op, input, options) => engine.call(op, input, options),
    list: (op, input = {}, options) => engine.call(op, input, options),
  };
}

/** Resolves after `count` turns of the event loop, once every callback and microtask queued before each turn has run. */
export async function turns(count = 1): Promise<void> {
  for (let turn = 0; turn < count; turn++) {
    await new Promise<void>((resolve) => {
      setImmediate(resolve);
    });
  }
}

export async function failure(promise: Promise<unknown>): Promise<RedmineError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof RedmineError) {
      return error;
    }
    throw error;
  }
  throw new Error("expected the call to reject");
}
