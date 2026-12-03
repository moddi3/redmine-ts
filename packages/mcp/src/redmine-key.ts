import { createRedmine, RedmineError } from "@redmine-ts/sdk";
import type { RedmineConfig } from "@redmine-ts/sdk";
import { forLog, hidingKeys, redactor } from "./api-keys.ts";
import { withUserAgent } from "./user-agent.ts";

/** claude.ai gives token calls 10 seconds, and a key check may sit in front of one. */
export const KEY_CHECK_TIMEOUT_MS = 8000;

export type KeyVerdict =
  | { readonly kind: "ok"; readonly admin?: boolean }
  | { readonly kind: "refused" }
  | { readonly kind: "unreachable" };

/** No API key holds one, and a runtime that refuses one in a header may print the key whole. */
export const hasControlCharacter = (text: string): boolean => /\p{Cc}/u.test(text);

/** A failed check goes to onError, a log, so it hides keys whatever the tools reveal. */
export async function checkCredential(
  redmine: RedmineConfig,
  { signal, onError }: { signal?: AbortSignal; onError?: (error: Error) => void } = {},
): Promise<KeyVerdict> {
  const { auth } = redmine;
  if (auth !== undefined && "apiKey" in auth && hasControlCharacter(auth.apiKey)) {
    return { kind: "refused" };
  }
  const redact = redactor(auth, false);
  const rm = createRedmine({
    ...redmine,
    fetch: hidingKeys(withUserAgent(redmine.fetch), redact),
    timeoutMs: Math.min(KEY_CHECK_TIMEOUT_MS, redmine.timeoutMs ?? KEY_CHECK_TIMEOUT_MS),
    retry: false,
  });
  try {
    const { admin } = await rm.users.current({}, { signal });
    return { kind: "ok", admin };
  } catch (error) {
    if (RedmineError.is(error, "unauthorized")) return { kind: "refused" };
    if (!signal?.aborted) onError?.(forLog(error, redact));
    return { kind: "unreachable" };
  }
}
