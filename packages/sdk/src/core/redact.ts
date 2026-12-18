import type { BaseUrl } from "./config.ts";
import { RedmineError } from "./errors.ts";
import { withinBase } from "./wire.ts";

const REDACTED = "REDACTED";

const OUTSIDE_PARTS = ["username", "password", "search", "hash"] as const;

export function eventUrl(url: URL, base: BaseUrl, credentials: ReadonlyArray<string>): string {
  let shown = url;
  // The client cannot tell a signature outside baseUrl from any other parameter.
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
    const lower = encoded.replaceAll(/%[0-9A-F]{2}/g, (hex) => hex.toLowerCase());
    for (const form of [credential, encoded, lower]) {
      href = href.replaceAll(form, REDACTED);
    }
  }
  return href;
}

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
  const { op, request_id, uploads, cause } = error;
  return new RedmineError({ ...data, location }, { op, request_id, uploads, cause });
}
