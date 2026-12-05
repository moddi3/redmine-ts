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
  const credentials = auths.flatMap((auth) => {
    const sent =
      auth && ("apiKey" in auth ? auth.apiKey : "bearer" in auth ? auth.bearer : undefined);
    return typeof sent === "string" && sent.length >= SHORTEST_CREDENTIAL_TO_HIDE ? [sent] : [];
  });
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

type Copies = Map<object, unknown>;

export function forLog(error: unknown, redact: Redact): Error {
  if (!(error instanceof Error)) {
    return new Error(redact(String(error)));
  }
  return copyError(error, redact, new Map());
}

function copyError(error: Error, redact: Redact, copies: Copies): Error {
  const copy = isRedmineError(error)
    ? new RedmineError(redact(error.data))
    : error instanceof AggregateError
      ? new AggregateError([])
      : new Error();
  copies.set(error, copy);
  copy.message = redact(error.message);
  if (copy.name !== error.name) {
    Object.defineProperty(copy, "name", {
      value: redact(error.name),
      writable: true,
      configurable: true,
    });
  }
  if ("cause" in error) {
    Object.defineProperty(copy, "cause", {
      value: forLogValue(error.cause, redact, copies),
      writable: true,
      configurable: true,
    });
  }
  if (error instanceof AggregateError && copy instanceof AggregateError) {
    copy.errors = error.errors.map((inner) => forLogValue(inner, redact, copies));
  }
  Object.assign(copy, fieldsForLog(Object.entries(error), redact, copies));
  copy.stack = error.stack && redact(error.stack);
  return copy;
}

function isRedmineError(value: Error): value is RedmineError {
  return value instanceof RedmineError;
}

function forLogValue(value: unknown, redact: Redact, copies: Copies): unknown {
  if (typeof value !== "object" || value === null) {
    return redact(value);
  }
  if (copies.has(value)) {
    return copies.get(value);
  }
  if (value instanceof Error) {
    return copyError(value, redact, copies);
  }
  const copy: Array<unknown> | JsonObject = Array.isArray(value) ? [] : {};
  copies.set(value, copy);
  return Object.assign(copy, fieldsForLog(Object.entries(value), redact, copies));
}

function fieldsForLog(
  fields: ReadonlyArray<[string, unknown]>,
  redact: Redact,
  copies: Copies,
): JsonObject {
  return Object.fromEntries(
    fields.map(([key, field]) => [
      redact(key),
      key === "api_key" ? HIDDEN : forLogValue(field, redact, copies),
    ]),
  );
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
