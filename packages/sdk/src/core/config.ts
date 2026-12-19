import { VERSIONS } from "../generated/versions.ts";
import type { RedmineVersion } from "../generated/versions.ts";
import type { RedmineError } from "./errors.ts";
import type { HttpMethod } from "./op.ts";
import { invalidInput } from "./util.ts";

export type Auth =
  /** Sent only as the X-Redmine-API-Key header. The `?key=` query form is not offered. */
  | { apiKey: string }
  | { basic: { login: string; password: string } }
  /** OAuth2 (Redmine 6.1+). */
  | { bearer: string | BearerSource };

export interface BearerSource {
  /**
   * Asked before each request until a `refresh()` succeeds, after which the client sends the refreshed token.
   * The wait counts against `timeoutMs`. An abort or a timeout stops the call's wait without cancelling the
   * promise, so one promise can serve many callers. A throw or a rejection fails the call as kind "credentials"
   * with the error as `cause`. The request it was for is not sent and the call is not retried, so retry inside `token()` if its source can blip.
   */
  token(): string | Promise<string>;
  /**
   * Called after a 401. Single-flight: concurrent 401s share one refresh. The failed request replays
   * once, and only when its body is replayable. A caller that aborts stops waiting without cancelling it.
   */
  refresh?(): string | Promise<string>;
}

export interface Authenticator {
  headers(): Promise<Record<string, string>>;
  onUnauthorized(sent: Readonly<Record<string, string>>): Promise<boolean>;
}

export function authenticator(auth: Auth | undefined): Authenticator {
  if (auth === undefined) {
    return fixedHeaders({});
  }
  if ("apiKey" in auth) {
    if (!auth.apiKey) {
      throw invalidInput("auth.apiKey is empty");
    }
    return fixedHeaders({ "X-Redmine-API-Key": auth.apiKey });
  }
  if ("basic" in auth) {
    const { login, password } = auth.basic;
    if (!login || login.includes(":")) {
      throw invalidInput("auth.basic.login must be non-empty and must not contain ':'");
    }
    const bytes = new TextEncoder().encode(`${login}:${password}`);
    return fixedHeaders({ Authorization: `Basic ${toBase64(bytes)}` });
  }
  const bearer = auth.bearer;
  if (typeof bearer === "string") {
    return fixedHeaders({ Authorization: `Bearer ${bearer}` });
  }
  return bearerAuthenticator(bearer);
}

export function credentialsIn(headers: Readonly<Record<string, string>>): Array<string> {
  const key = headers["X-Redmine-API-Key"];
  const token = headers.Authorization?.match(/^Bearer (.+)$/)?.[1];
  return [key, token].flatMap((credential) => (credential ? [credential] : []));
}

function fixedHeaders(headers: Record<string, string>): Authenticator {
  return {
    headers: async () => ({ ...headers }),
    onUnauthorized: async () => false,
  };
}

function bearerAuthenticator(source: BearerSource): Authenticator {
  const refresh = source.refresh?.bind(source);
  let refreshed: string | undefined;
  let inflight: Promise<boolean> | undefined;
  return {
    async headers() {
      return { Authorization: `Bearer ${refreshed ?? (await source.token())}` };
    },
    async onUnauthorized(sent) {
      if (!refresh) {
        return false;
      }
      if (refreshed !== undefined && sent.Authorization !== `Bearer ${refreshed}`) {
        return true;
      }
      inflight ??= (async () => {
        try {
          refreshed = await refresh();
          return true;
        } finally {
          inflight = undefined;
        }
      })();
      return inflight;
    },
  };
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

/** The access modes, least strict first. */
export const ACCESS_MODES = ["full", "no-delete", "read-only"] as const;

/**
 * Which HTTP methods the client sends. Anything else is refused with kind "access_denied" before a request, and
 * so is an update that would make Redmine delete records under "no-delete".
 */
export type Access = (typeof ACCESS_MODES)[number];

/** True when `mode` refuses everything `than` refuses. */
export function isAtLeastAsStrict(mode: Access, than: Access): boolean {
  return ACCESS_MODES.indexOf(mode) >= ACCESS_MODES.indexOf(than);
}

const ACCESS_METHODS = {
  "read-only": ["GET"],
  "no-delete": ["GET", "POST", "PUT", "PATCH"],
} as const;

export type AllowedMethods = { full: HttpMethod } & {
  [A in Exclude<Access, "full">]: (typeof ACCESS_METHODS)[A][number];
};

export function allows(access: Exclude<Access, "full">, method: HttpMethod): boolean {
  const methods: ReadonlyArray<HttpMethod> = ACCESS_METHODS[access];
  return methods.includes(method);
}

export interface RetryPolicy {
  /** Extra attempts after the first. Default 2. */
  attempts: number;
  /** Full-jitter exponential backoff base. Default 250. */
  baseMs: number;
  /** Cap for backoff and for Retry-After. Default 5000. */
  maxMs: number;
}

export const DEFAULT_RETRY: RetryPolicy = { attempts: 2, baseMs: 250, maxMs: 5000 };

export interface RedmineConfig<
  V extends RedmineVersion = RedmineVersion,
  A extends Access = Access,
> {
  /** "https://host/redmine" and "https://host/redmine/" are the same; the subpath is kept. Userinfo is rejected. */
  baseUrl: string | URL;
  auth?: Auth;
  /**
   * The server's Redmine version, declared because Redmine never reports it. Narrows the client type and
   * refuses operations the version lacks before any request. Omit it to get every operation, unguarded.
   */
  version?: V;
  /**
   * "read-only" sends only GET, "no-delete" refuses DELETE and updates that delete, such as blank journal
   * notes, "full" (the default) sends everything. Applies to every method, listing, extra and `rm.request`, and
   * is checked before any request. A literal also narrows the client type to the methods it allows.
   */
  access?: A;
  /** For proxies, internal CAs, browsers behind a CORS proxy, and tests. Default globalThis.fetch. */
  fetch?: typeof fetch;
  /** Per attempt. Default 30000. */
  timeoutMs?: number;
  /** In-flight requests per client (shared with clients derived through `with`). Default 4. */
  maxConcurrent?: number;
  retry?: Partial<RetryPolicy> | false;
  /**
   * Symptom-based response fixes, such as hours arriving as "8/1", or journals, changesets and news
   * comments that Redmine reverses for a user who reads comments newest first. Default true.
   */
  normalize?: boolean;
  /**
   * One observation point for logging and audit. Events carry no headers. A URL shows "REDACTED" in place of the
   * API key and the bearer token. For an address outside `baseUrl`, it also shows "REDACTED" in place of the
   * userinfo, the query and the fragment. The path of that address stays, and so do an error's `body` and `cause`.
   */
  onEvent?: (event: SdkEvent) => void;
}

export type SdkEvent =
  | { type: "request"; op: string; method: string; url: string; attempt: number }
  | { type: "response"; op: string; status: number; ms: number; attempt: number }
  | { type: "retry"; op: string; attempt: number; delay_ms: number; reason: string }
  | { type: "error"; op: string; error: RedmineError };

/** Per-call options. `rm.with(options)` bakes them into a derived client. Never global state. */
export interface CallOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  /** X-Redmine-Switch-User. Only an admin key switches (a non-admin key silently stays itself); a bad login fails with kind "switch_user_rejected". */
  as?: string;
  retry?: Partial<RetryPolicy> | false;
  /**
   * Gets the status of each response this call receives, retries included, so the last one is the
   * response the call resolved with, such as 201 for a create through `rm.request`.
   */
  onResponse?: (response: { readonly status: number }) => void;
  /** Sends this call's requests in place of the client's `fetch`, under the same concurrency limit. */
  fetch?: typeof fetch;
}

declare const endsWithSlash: unique symbol;

export type BaseUrl = URL & { readonly [endsWithSlash]: true };

export interface ResolvedConfig {
  readonly base: BaseUrl;
  readonly version: RedmineVersion | undefined;
  readonly access: Access;
  readonly fetch: typeof fetch;
  readonly timeoutMs: number;
  readonly maxConcurrent: number;
  readonly retry: RetryPolicy | null;
  readonly normalize: boolean;
  readonly auth: Authenticator;
  readonly onEvent: ((event: SdkEvent) => void) | undefined;
}

export function resolveConfig(config: RedmineConfig): ResolvedConfig {
  const { fetch: custom, version, access = "full" } = config;
  if (version !== undefined && !VERSIONS.includes(version)) {
    throw invalidInput(
      `unsupported Redmine version "${String(version)}", expected one of ${VERSIONS.join(", ")}`,
    );
  }
  if (!ACCESS_MODES.includes(access)) {
    throw invalidInput(
      `access must be "full", "no-delete" or "read-only", got "${String(access)}"`,
    );
  }
  return {
    base: parseBase(config.baseUrl),
    version,
    access,
    // Called through a wrapper: a bare `globalThis.fetch` throws "Illegal invocation" when called as a method.
    fetch: custom ?? ((input, init) => globalThis.fetch(input, init)),
    timeoutMs: timerMs("timeoutMs", config.timeoutMs ?? 30_000),
    maxConcurrent: positiveInteger("maxConcurrent", config.maxConcurrent ?? 4),
    retry: resolveRetry(config.retry ?? {}),
    normalize: config.normalize ?? true,
    auth: authenticator(config.auth),
    onEvent: config.onEvent,
  };
}

export function resolveRetry(retry: Partial<RetryPolicy> | false): RetryPolicy | null {
  if (retry === false) {
    return null;
  }
  const { attempts, baseMs, maxMs } = { ...DEFAULT_RETRY, ...retry };
  return {
    attempts: nonNegativeInteger("retry.attempts", attempts),
    baseMs: nonNegative("retry.baseMs", baseMs),
    maxMs: nonNegative("retry.maxMs", maxMs),
  };
}

function parseBase(raw: string | URL): BaseUrl {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw invalidInput("baseUrl is not a valid absolute URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw invalidInput(`baseUrl must be http or https, got ${url.protocol}`);
  }
  if (url.username || url.password) {
    throw invalidInput("baseUrl must not contain credentials, pass them through `auth`");
  }
  if (!url.pathname.endsWith("/")) {
    url.pathname += "/";
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- BaseUrl brands the URL normalized above
  return url as BaseUrl;
}

/** setTimeout keeps a delay in a signed 32-bit integer and fires a longer one after 1 ms. */
const MAX_TIMER_MS = 2 ** 31 - 1;

export function timerMs(name: string, value: number, op?: string): number {
  if (!Number.isFinite(value) || value <= 0 || value > MAX_TIMER_MS) {
    throw invalidInput(
      `${name} must be a positive number of milliseconds up to ${MAX_TIMER_MS}`,
      op,
    );
  }
  return value;
}

export function positiveInteger(name: string, value: number, op?: string): number {
  if (!Number.isInteger(value) || value < 1) {
    throw invalidInput(`${name} must be a positive integer`, op);
  }
  return value;
}

function nonNegative(name: string, value: number): number {
  if (!Number.isFinite(value) || value < 0) {
    throw invalidInput(`${name} must be a non-negative number`);
  }
  return value;
}

export function nonNegativeInteger(name: string, value: number, op?: string): number {
  if (!Number.isInteger(value) || value < 0) {
    throw invalidInput(`${name} must be a non-negative integer`, op);
  }
  return value;
}
