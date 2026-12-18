import type { BaseUrl } from "./config.ts";
import { RedmineError } from "./errors.ts";
import { withinBase } from "./wire.ts";

const REDACTED = "REDACTED";

// Redmine reads an API key from this query parameter.
const KEY_PARAM = "key";

export function eventUrl(url: URL, base: BaseUrl, credentials: ReadonlyArray<string>): string {
  const shown = new URL(url);
  // Redmine or a proxy can send a Location with a password in it, under baseUrl too.
  for (const part of ["username", "password"] as const) {
    if (shown[part] !== "") {
      shown[part] = REDACTED;
    }
  }
  // The client cannot tell a signature outside baseUrl from any other parameter.
  const inside = withinBase(url, base);
  if (!inside && shown.hash !== "") {
    shown.hash = REDACTED;
  }
  const holds = (raw: string): boolean =>
    [raw, decoded(raw), decoded(raw.replaceAll("+", " "))].some((text) =>
      credentials.some((credential) => text.includes(credential)),
    );
  const path = decoded(shown.pathname);
  const maskedPath = credentials.reduce(
    (text, credential) => text.replaceAll(credential, REDACTED),
    path,
  );
  if (maskedPath !== path) {
    shown.pathname = maskedPath;
  }
  if (shown.search !== "") {
    shown.search = inside
      ? shown.search
          .slice(1)
          .split("&")
          .map((pair) => {
            const [name = "", ...value] = pair.split("=");
            return decoded(name) === KEY_PARAM || holds(value.join("="))
              ? `${name}=${REDACTED}`
              : pair;
          })
          .join("&")
      : REDACTED;
  }
  return shown.href;
}

function decoded(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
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
