import type { BaseUrl } from "./config.ts";
import { RedmineError } from "./errors.ts";
import { withinBase } from "./wire.ts";

/** What an event shows in place of a credential, and of each part of an address outside baseUrl that can carry one. */
export const REDACTED = "REDACTED";

const OUTSIDE_PARTS = ["username", "password", "search", "hash"] as const;

/**
 * The URL an event shows. Each of `credentials` is masked as it is and percent-encoded. An address outside
 * `baseUrl` also has its userinfo, query and fragment masked, because the client cannot tell a signature there
 * from any other parameter.
 */
export function eventUrl(url: URL, base: BaseUrl, credentials: ReadonlyArray<string>): string {
  let shown = url;
  if (!withinBase(url, base)) {
    shown = new URL(url);
    for (const part of OUTSIDE_PARTS) {
      if (shown[part] !== "") {
        shown[part] = REDACTED;
      }
    }
  }
  let href = shown.href;
  for (const credential of credentials) {
    const encoded = encodeURIComponent(credential);
    for (const form of [credential, encoded, encoded.replaceAll(/%[0-9A-F]{2}/g, lowerCase)]) {
      href = href.replaceAll(form, REDACTED);
    }
  }
  return href;
}

/** The error an event carries: `error` itself, or a copy whose `location` reads as `eventUrl` shows it. */
export function eventError(
  error: RedmineError,
  base: BaseUrl,
  credentials: ReadonlyArray<string>,
): RedmineError {
  const { data } = error;
  if (data.kind !== "moved" || data.location === undefined) {
    return error;
  }
  const location = eventUrl(new URL(data.location), base, credentials);
  if (location === data.location) {
    return error;
  }
  return new RedmineError(
    { ...data, location },
    {
      ...(error.op === undefined ? {} : { op: error.op }),
      ...(error.request_id === undefined ? {} : { request_id: error.request_id }),
      ...(error.uploads === undefined ? {} : { uploads: error.uploads }),
      cause: error.cause,
    },
  );
}

const lowerCase = (text: string): string => text.toLowerCase();
