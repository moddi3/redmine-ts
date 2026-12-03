// Redmine sends working API keys as api_key. A user gets their own key, and an admin gets the key of
// any user. Keys are hidden in each response as it arrives, before any code reads or cuts its text,
// because a cut through a key leaves a start that no longer matches it.

import { RedmineError } from "@redmine-ts/sdk";
import type { Auth } from "@redmine-ts/sdk";

const HIDDEN = "[hidden by @redmine-ts/mcp]";

const SHORTEST_CREDENTIAL_TO_HIDE = 20;

export interface Redact {
  (text: string): string;
  (error: RedmineError): ReturnType<RedmineError["toJSON"]>;
  (value: unknown): unknown;
}

/** With `reveal`, nothing is hidden, and an error still becomes its JSON. */
export function redactor(auth: Auth | undefined, reveal: boolean): Redact {
  const sent =
    auth && ("apiKey" in auth ? auth.apiKey : "bearer" in auth ? auth.bearer : undefined);
  const credential =
    !reveal && typeof sent === "string" && sent.length >= SHORTEST_CREDENTIAL_TO_HIDE
      ? sent
      : undefined;
  function redact(text: string): string;
  function redact(error: RedmineError): ReturnType<RedmineError["toJSON"]>;
  function redact(value: unknown): unknown;
  function redact(value: unknown): unknown {
    if (typeof value === "string") {
      return credential === undefined ? value : value.replaceAll(credential, HIDDEN);
    }
    if (value instanceof RedmineError) return redact(value.toJSON());
    if (Array.isArray(value)) return value.map(redact);
    if (typeof value !== "object" || value === null) return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, field]) => [
        key,
        key === "api_key" && !reveal ? HIDDEN : redact(field),
      ]),
    );
  }
  return redact;
}

/**
 * `error` as a log may show it: a copy of the same class with `redact` applied to its message, stack,
 * own fields, causes and inner errors. A RedmineError's message is rebuilt from the hidden data.
 */
export function forLog(error: unknown, redact: Redact): Error {
  if (!(error instanceof Error)) return new Error(redact(String(error)));
  const cause = "cause" in error ? { cause: forLogValue(error.cause, redact) } : {};
  let copy: Error;
  if (error instanceof RedmineError) {
    copy = new RedmineError(redact(error.data) as RedmineError["data"], {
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
    Object.setPrototypeOf(copy, Object.getPrototypeOf(error));
    Object.assign(copy, fieldsForLog(error, redact));
  }
  copy.stack = error.stack && redact(error.stack);
  return copy;
}

function forLogValue(value: unknown, redact: Redact): unknown {
  if (value instanceof Error) return forLog(value, redact);
  if (Array.isArray(value)) return value.map((item) => forLogValue(item, redact));
  if (typeof value !== "object" || value === null) return redact(value);
  return fieldsForLog(value, redact);
}

function fieldsForLog(value: object, redact: Redact): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(value).map(([key, field]) => [key, forLogValue(field, redact)]),
  );
}

/** The Accept the SDK sends for a file download, and for nothing else. */
const FILE = "*/*";

/** An api_key in JSON text, its value cut anywhere or not, as in a body that does not parse. */
const API_KEY_IN_TEXT = /("api_key"\s*:\s*)"(?:[^"\\]|\\.)*"?/g;

/**
 * `send` with the keys hidden in every body Redmine answers but a file's. The SDK calls `fetch(url, init)`,
 * and a request is a file download only when `init.headers` ask for exactly FILE, so a successful download
 * writes as stored. Any other request, a `Request` input included, and any failure, is hidden.
 */
export function hidingKeys(send: typeof fetch, redact: Redact): typeof fetch {
  return async (input, init) => {
    const file = !(input instanceof Request) && new Headers(init?.headers).get("accept") === FILE;
    const response = await send(input, init);
    if (file && response.ok) return response;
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

function hide(text: string, redact: Redact): string {
  try {
    return JSON.stringify(redact(JSON.parse(text)));
  } catch {
    return redact(text).replace(API_KEY_IN_TEXT, `$1"${HIDDEN}"`);
  }
}
