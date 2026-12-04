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

export function redactor(auth: Auth | undefined): Redact {
  const sent =
    auth && ("apiKey" in auth ? auth.apiKey : "bearer" in auth ? auth.bearer : undefined);
  const credential =
    typeof sent === "string" && sent.length >= SHORTEST_CREDENTIAL_TO_HIDE ? sent : undefined;
  function redact(text: string): string;
  function redact(error: RedmineError): ReturnType<RedmineError["toJSON"]>;
  function redact(data: RedmineErrorData): RedmineErrorData;
  function redact(record: JsonObject): JsonObject;
  function redact(value: unknown): unknown;
  function redact(value: unknown): unknown {
    if (typeof value === "string") {
      return credential === undefined ? value : value.replaceAll(credential, HIDDEN);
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

export function forLog(error: unknown, redact: Redact): Error {
  if (!(error instanceof Error)) {
    return new Error(redact(String(error)));
  }
  const cause = "cause" in error ? { cause: forLogValue(error.cause, redact) } : {};
  let copy: Error;
  if (isRedmineError(error)) {
    copy = new RedmineError(redact(error.data), {
      op: error.op,
      request_id: error.request_id && redact(error.request_id),
      ...cause,
    });
  } else {
    copy =
      error instanceof AggregateError
        ? new AggregateError(
            error.errors.map((inner) => forLogValue(inner, redact)),
            redact(error.message),
            cause,
          )
        : new Error(redact(error.message), cause);
    Object.setPrototypeOf(copy, Reflect.getPrototypeOf(error));
    Object.assign(copy, fieldsForLog(Object.entries(error), redact));
  }
  copy.stack = error.stack && redact(error.stack);
  return copy;
}

function isRedmineError(value: unknown): value is RedmineError {
  return value instanceof RedmineError;
}

function forLogValue(value: unknown, redact: Redact): unknown {
  if (value instanceof Error) {
    return forLog(value, redact);
  }
  if (Array.isArray(value)) {
    return value.map((item) => forLogValue(item, redact));
  }
  if (typeof value !== "object" || value === null) {
    return redact(value);
  }
  return fieldsForLog(Object.entries(value), redact);
}

function fieldsForLog(fields: ReadonlyArray<[string, unknown]>, redact: Redact): JsonObject {
  return Object.fromEntries(fields.map(([key, field]) => [key, forLogValue(field, redact)]));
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
