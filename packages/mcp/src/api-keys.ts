import { RedmineError } from "@redmine-ts/sdk";
import type { Auth, RedmineErrorData } from "@redmine-ts/sdk";
import type { JsonObject } from "./json.ts";

const HIDDEN = "[hidden by @redmine-ts/mcp]";

const SHORTEST_CREDENTIAL_TO_HIDE = 20;

export interface Redact {
  (text: string): string;
  (error: RedmineError): ReturnType<RedmineError["toJSON"]>;
  (data: RedmineErrorData): RedmineErrorData;
  (record: JsonObject): JsonObject;
  (value: unknown): unknown;
}

export function revealKeys(text: string): string;
export function revealKeys(error: RedmineError): ReturnType<RedmineError["toJSON"]>;
export function revealKeys(data: RedmineErrorData): RedmineErrorData;
export function revealKeys(record: JsonObject): JsonObject;
export function revealKeys(value: unknown): unknown;
export function revealKeys(value: unknown): unknown {
  return value instanceof RedmineError ? value.toJSON() : value;
}

export function redactor(...auths: ReadonlyArray<Auth | undefined>): Redact {
  const credentials = auths
    .flatMap((auth) => {
      const sent =
        auth && ("apiKey" in auth ? auth.apiKey : "bearer" in auth ? auth.bearer : undefined);
      return typeof sent === "string" && sent.length >= SHORTEST_CREDENTIAL_TO_HIDE ? [sent] : [];
    })
    .toSorted((a, b) => b.length - a.length);
  function redact(text: string): string;
  function redact(error: RedmineError): ReturnType<RedmineError["toJSON"]>;
  function redact(data: RedmineErrorData): RedmineErrorData;
  function redact(record: JsonObject): JsonObject;
  function redact(value: unknown): unknown;
  function redact(value: unknown): unknown {
    if (typeof value === "string") {
      return credentials.reduce((text, credential) => text.replaceAll(credential, HIDDEN), value);
    }
    if (value instanceof RedmineError) {
      return redact(value.toJSON());
    }
    if (Array.isArray(value)) {
      return value.map(redact);
    }
    if (typeof value !== "object" || value === null) {
      return value;
    }
    return Object.fromEntries(
      Object.entries(value).map(([key, field]) => [
        key,
        key === "api_key" ? HIDDEN : redact(field),
      ]),
    );
  }
  return redact;
}

const MAX_ERROR_DEPTH = 4;
const MAX_FIELD_DEPTH = 4;
const MAX_ENTRIES = 50;
const MAX_VALUES = 1000;
const UNCOPYABLE = "The server could not copy this error for the log";

interface Copying {
  readonly redact: Redact;
  readonly copies: Map<object, unknown>;
  values: number;
}

type Copy = Error | JsonObject | Array<unknown>;

interface Depth {
  readonly errors: number;
  readonly fields: number;
}

export function forLog(error: unknown, redact: Redact): Error {
  try {
    return error instanceof Error
      ? copyError(error, { redact, copies: new Map(), values: 0 }, 0)
      : new Error(redact(String(error)));
  } catch {
    return fallback(error, redact);
  }
}

function fallback(error: unknown, redact: Redact): Error {
  try {
    if (!(error instanceof Error)) {
      return new Error(UNCOPYABLE);
    }
    const copy = new Error(redact(String(error.message)));
    define(copy, "name", redact(String(error.constructor.name)), false);
    return copy;
  } catch {
    return new Error(UNCOPYABLE);
  }
}

function copyError(error: Error, copying: Copying, errors: number): Error {
  const message = copying.redact(error.message);
  const copy = isRedmineError(error)
    ? new RedmineError(error.data)
    : error instanceof AggregateError
      ? new AggregateError([], message)
      : new Error(message);
  copying.copies.set(error, copy);
  define(copy, "message", message, false);
  if (copy.name !== error.name) {
    define(copy, "name", copying.redact(error.name), false);
  }
  if ("cause" in error) {
    define(copy, "cause", copyValue(error.cause, copying, { errors, fields: 0 }), false);
  }
  if (error instanceof AggregateError) {
    define(copy, "errors", copyValue(error.errors, copying, { errors, fields: 0 }), false);
  }
  const fields = Object.entries(error);
  fill(copy, fields, fields.length, copying, { errors, fields: 0 });
  define(copy, "stack", error.stack && copying.redact(error.stack), false);
  return copy;
}

function isRedmineError(value: Error): value is RedmineError {
  return value instanceof RedmineError;
}

function copyValue(value: unknown, copying: Copying, depth: Depth) {
  if (typeof value !== "object" || value === null) {
    return copying.redact(value);
  }
  if (copying.copies.has(value)) {
    return copying.copies.get(value);
  }
  if (++copying.values > MAX_VALUES) {
    return `[left out: more than ${MAX_VALUES} values]`;
  }
  if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) {
    return `[${value.constructor.name} of ${value.byteLength} bytes]`;
  }
  if (value instanceof Error) {
    return depth.errors < MAX_ERROR_DEPTH
      ? copyError(value, copying, depth.errors + 1)
      : `[left out: errors nested more than ${MAX_ERROR_DEPTH} deep]`;
  }
  if (depth.fields >= MAX_FIELD_DEPTH) {
    return `[left out: fields nested more than ${MAX_FIELD_DEPTH} deep]`;
  }
  const inner = { errors: depth.errors, fields: depth.fields + 1 };
  if (Array.isArray(value)) {
    const copy: Array<unknown> = [];
    copying.copies.set(value, copy);
    fill(copy, Object.entries(value.slice(0, MAX_ENTRIES)), value.length, copying, inner);
    return copy;
  }
  const copy: JsonObject = {};
  copying.copies.set(value, copy);
  const fields = Object.entries(value);
  fill(copy, fields, fields.length, copying, inner);
  return copy;
}

function fill(
  copy: Copy,
  entries: ReadonlyArray<[string, unknown]>,
  total: number,
  copying: Copying,
  depth: Depth,
): void {
  for (const [key, value] of entries.slice(0, MAX_ENTRIES)) {
    const field = key === "api_key" ? HIDDEN : copyValue(value, copying, depth);
    define(copy, copying.redact(key), field, true);
  }
  if (total > MAX_ENTRIES) {
    const leftOut = `[left out: ${total - MAX_ENTRIES} more entries]`;
    define(copy, Array.isArray(copy) ? String(MAX_ENTRIES) : "[left out]", leftOut, true);
  }
}

function define(target: Copy, key: string, value: unknown, enumerable: boolean): void {
  Object.defineProperty(target, key, { value, enumerable, writable: true, configurable: true });
}

const SDK_DOWNLOAD_ACCEPT = "*/*";

const API_KEY_IN_TEXT = /("api_key"\s*:\s*)"(?:[^"\\]|\\.)*"?/g;

export function hidingKeys(send: typeof fetch, redact: Redact): typeof fetch {
  return async (input, init) => {
    const response = await send(input, init);
    if (response.ok && isSdkDownload(input, init)) {
      return response;
    }
    const text = await response.text();
    const headers = new Headers(response.headers);
    headers.delete("content-length");
    headers.delete("content-encoding");
    return new Response(text === "" ? null : hide(text, redact), {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  };
}

function isSdkDownload(...[input, init]: Parameters<typeof fetch>): boolean {
  return (
    !(input instanceof Request) && new Headers(init?.headers).get("accept") === SDK_DOWNLOAD_ACCEPT
  );
}

function hide(text: string, redact: Redact): string {
  try {
    return JSON.stringify(redact(JSON.parse(text)));
  } catch {
    return redact(text).replaceAll(API_KEY_IN_TEXT, `$1"${HIDDEN}"`);
  }
}
