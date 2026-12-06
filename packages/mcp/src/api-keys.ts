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

type Logged = string | number | boolean | null | undefined | Error | LoggedObject | Array<Logged>;

interface LoggedObject {
  [key: string]: Logged;
}

interface Copying {
  readonly redact: Redact;
  readonly copies: Map<object, Logged>;
  values: number;
}

interface Depth {
  readonly errors: number;
  readonly fields: number;
}

export function forLog(error: unknown, redact: Redact): Error {
  const copying: Copying = { redact, copies: new Map(), values: 0 };
  try {
    return isError(error) ? copyError(error, copying, 0) : new Error(text(error, copying));
  } catch {
    return fallback(error, copying);
  }
}

function fallback(error: unknown, copying: Copying): Error {
  try {
    if (!isError(error)) {
      return new Error(UNCOPYABLE);
    }
    const copy = new Error(text(error.message, copying));
    define(copy, "name", text(error.constructor.name, copying), false);
    return copy;
  } catch {
    return new Error(UNCOPYABLE);
  }
}

function isError(value: unknown): value is Error {
  return value instanceof Error || Object.prototype.toString.call(value) === "[object Error]";
}

function text(value: unknown, copying: Copying): string {
  return copying.redact(String(value));
}

function copyError(error: Error, copying: Copying, errors: number): Error {
  const depth = { errors, fields: 0 };
  const message = text(error.message, copying);
  const data = error instanceof RedmineError ? logged(error.data, copying, depth) : undefined;
  const copy = isErrorData(data)
    ? new RedmineError(data)
    : error instanceof AggregateError
      ? new AggregateError([], message)
      : new Error(message);
  copying.copies.set(error, copy);
  define(copy, "message", message, false);
  const name = text(error.name, copying);
  if (copy.name !== name) {
    define(copy, "name", name, false);
  }
  if ("cause" in error) {
    define(copy, "cause", logged(error.cause, copying, depth), false);
  }
  if (error instanceof AggregateError) {
    define(copy, "errors", logged(error.errors, copying, depth), false);
  }
  const keys = Object.keys(error);
  fill(copy, error, keys, keys.length, copying, depth);
  define(copy, "stack", text(error.stack ?? `${name}: ${message}`, copying), false);
  return copy;
}

function isErrorData(value: unknown): value is RedmineErrorData {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    !(value instanceof Error) &&
    "kind" in value &&
    typeof value.kind === "string"
  );
}

function logged(value: unknown, copying: Copying, depth: Depth): Logged {
  switch (typeof value) {
    case "string":
      return copying.redact(value);
    case "number":
    case "boolean":
    case "undefined":
      return value;
    case "bigint":
      return String(value);
    case "symbol":
      return "[symbol]";
    case "function":
      return "[function]";
    case "object":
      break;
  }
  if (value === null) {
    return null;
  }
  const boxed = BOXED.has(Object.prototype.toString.call(value)) || Object.hasOwn(value, "0");
  const primitive = boxed && !Array.isArray(value) ? unboxed(value) : value;
  if (primitive !== value) {
    return logged(primitive, copying, depth);
  }
  if (copying.copies.has(value)) {
    return copying.copies.get(value);
  }
  if (++copying.values > MAX_VALUES) {
    return `[left out: more than ${MAX_VALUES} objects]`;
  }
  if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) {
    return `[binary data of ${Number(value.byteLength)} bytes]`;
  }
  if (isError(value)) {
    return depth.errors < MAX_ERROR_DEPTH
      ? copyError(value, copying, depth.errors + 1)
      : `[left out: errors nested more than ${MAX_ERROR_DEPTH} deep]`;
  }
  if (depth.fields >= MAX_FIELD_DEPTH) {
    return `[left out: fields nested more than ${MAX_FIELD_DEPTH} deep]`;
  }
  const inner = { errors: depth.errors, fields: depth.fields + 1 };
  if (Array.isArray(value)) {
    const copy: Array<Logged> = [];
    copying.copies.set(value, copy);
    const length = Math.min(value.length, MAX_ENTRIES);
    const keys = Array.from({ length }, (_, index) => String(index));
    fill(copy, value, keys, value.length, copying, inner);
    return copy;
  }
  const copy: LoggedObject = {};
  copying.copies.set(value, copy);
  const keys = Object.keys(value);
  fill(copy, value, keys, keys.length, copying, inner);
  return copy;
}

const BOXED = new Set([
  "[object String]",
  "[object Number]",
  "[object Boolean]",
  "[object BigInt]",
]);

const UNBOXERS: ReadonlyArray<(value: unknown) => unknown> = [
  (value) => String.prototype.valueOf.call(value),
  (value) => Number.prototype.valueOf.call(value),
  (value) => Boolean.prototype.valueOf.call(value),
  (value) => BigInt.prototype.valueOf.call(value),
];

function unboxed(value: unknown): unknown {
  for (const unbox of UNBOXERS) {
    try {
      return unbox(value);
    } catch {
      continue;
    }
  }
  return value;
}

function fill(
  copy: Error | LoggedObject | Array<Logged>,
  source: unknown,
  keys: ReadonlyArray<string>,
  total: number,
  copying: Copying,
  depth: Depth,
): void {
  for (const key of keys.slice(0, MAX_ENTRIES)) {
    const field = Object.getOwnPropertyDescriptor(source, key);
    const value: unknown = field?.get ? field.get.call(source) : field?.value;
    define(
      copy,
      copying.redact(key),
      key === "api_key" ? HIDDEN : logged(value, copying, depth),
      true,
    );
  }
  if (total > MAX_ENTRIES) {
    const leftOut = `[left out: ${total - MAX_ENTRIES} more entries]`;
    define(copy, Array.isArray(copy) ? String(MAX_ENTRIES) : "[left out]", leftOut, true);
  }
}

function define(
  target: Error | LoggedObject | Array<Logged>,
  key: string,
  value: Logged,
  enumerable: boolean,
): void {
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
