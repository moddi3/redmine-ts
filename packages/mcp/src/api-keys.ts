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

/** The Accept the SDK sends for a file download, and for nothing else. */
const FILE = "*/*";

/** An api_key in JSON text, its value cut anywhere or not, as in a body that does not parse. */
const API_KEY_IN_TEXT = /("api_key"\s*:\s*)"(?:[^"\\]|\\.)*"?/g;

/**
 * `send` with the keys hidden in every body Redmine answers but a file's. A request is a file download
 * only when its Accept is exactly FILE, so a successful download writes as stored. Any other request,
 * an unknown one included, and any failure, is hidden.
 */
export function hidingKeys(send: typeof fetch, redact: Redact): typeof fetch {
  return async (input, init) => {
    const file = accept(input, init) === FILE;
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

/** The Accept fetch sends: `init.headers` replace the headers of a Request input. */
function accept(input: Parameters<typeof fetch>[0], init: RequestInit | undefined): string | null {
  if (init?.headers !== undefined) return new Headers(init.headers).get("accept");
  return input instanceof Request ? input.headers.get("accept") : null;
}

function hide(text: string, redact: Redact): string {
  try {
    return JSON.stringify(redact(JSON.parse(text)));
  } catch {
    return redact(text).replace(API_KEY_IN_TEXT, `$1"${HIDDEN}"`);
  }
}
