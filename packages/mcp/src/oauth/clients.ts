import type { JSONWebKeySet } from "jose";
import { z } from "zod";
import { isSigningAlg, peek, verifyAssertion } from "./assertion.ts";
import type { SigningAlg, Verified } from "./assertion.ts";
import type { Sealer } from "./seal.ts";
import { readText } from "./web.ts";
import type { JsonObject } from "@redmine-ts/toolkit";

export interface Client {
  id: string;
  name: string | undefined;
  documentHost: string | undefined;
  redirectUris: ReadonlyArray<string>;
  authentication: ClientAuthentication;
}

export type ClientAuthentication =
  | { method: "none" }
  | {
      method: "private_key_jwt";
      keys: { set: JSONWebKeySet } | { uri: string };
      alg: SigningAlg | undefined;
    };

export type Unauthenticated = { refused: string } | { unreachable: string };

export interface ClientsOptions {
  sealer: Sealer;
  fetch: typeof fetch;
  allowedHosts: ReadonlyArray<string> | undefined;
  audiences: ReadonlyArray<string>;
}

const DOCUMENT_MAX_BYTES = 5 * 1024;
const FETCH_TIMEOUT_MS = 5000;
const CACHE_MS = 5 * 60_000;
const CACHE_SIZE = 256;
const DOCUMENT_FETCHES = 8;
/**
 * A fetch settles within its timeout, unless the request that started it was cancelled, as Workers
 * cancel the work of a request whose client disconnects.
 */
const FLIGHT_MS = FETCH_TIMEOUT_MS + 1000;
const STALE_MS = 60 * 60_000;
const UNFETCHED = "its metadata document could not be fetched";
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

const KEY_SET_MAX_BYTES = 16 * 1024;
const KEY_SET_FETCHES = 4;
const KEY_SET_REFETCH_MS = 60_000;

export const BUSY: unique symbol = Symbol("busy");
export const BUSY_RETRY_SECONDS: number = FETCH_TIMEOUT_MS / 1000;

const NAME_MAX_LENGTH = 100;
const REGISTERED_REDIRECTS = 5;
const REDIRECT_MAX_LENGTH = 256;

const Document = z.object({
  client_id: z.string(),
  // oxlint-disable-next-line unicorn/prefer-top-level-await -- a zod fallback, not a promise
  client_name: z.string().trim().min(1).max(NAME_MAX_LENGTH).optional().catch(undefined),
  redirect_uris: z.array(z.string()).min(1).max(20),
  token_endpoint_auth_method: z.string().optional(),
  token_endpoint_auth_signing_alg: z.unknown().optional(),
  jwks: z.unknown().optional(),
  jwks_uri: z.unknown().optional(),
  client_secret: z
    .undefined({ error: "a metadata document must not carry a client_secret" })
    .optional(),
});

const KeySet = z.object({
  keys: z.array(
    z.looseObject({ kty: z.string(), kid: z.string().optional(), use: z.string().optional() }),
  ),
});

const Registration = z.object({
  // oxlint-disable-next-line unicorn/prefer-top-level-await -- a zod fallback, not a promise
  client_name: z.string().trim().min(1).max(NAME_MAX_LENGTH).optional().catch(undefined),
  redirect_uris: z.array(z.string().max(REDIRECT_MAX_LENGTH)).min(1).max(REGISTERED_REDIRECTS),
  token_endpoint_auth_method: z.string().optional(),
});

interface Sealed {
  n?: string;
  r: Array<string>;
}

export type Registered =
  | { ok: true; body: JsonObject }
  | { ok: false; error: "invalid_client_metadata" | "invalid_redirect_uri"; description: string };

export interface Clients {
  resolve(clientId: string): Promise<Client | string | typeof BUSY>;
  authenticate(
    clientId: string,
    assertion: string,
  ): Promise<Verified | Unauthenticated | typeof BUSY>;
  register(metadata: unknown): Promise<Registered>;
}

export function createClients({ sealer, fetch, allowedHosts, audiences }: ClientsOptions): Clients {
  const documents = new Map<string, { client: Client; fetched: number }>();
  const documentFetches = createSharedFetches<Client | string>(DOCUMENT_FETCHES);
  const keySets = new Map<string, { set: JSONWebKeySet; fetched: number }>();
  const keySetFetches = createSharedFetches<JSONWebKeySet | Unauthenticated>(KEY_SET_FETCHES);
  const admitted = (host: string) => allowedHosts === undefined || allowedHosts.includes(host);

  async function resolve(clientId: string): Promise<Client | string | typeof BUSY> {
    if (clientId.startsWith("https://")) {
      return fetchDocument(clientId);
    }
    const sealed = await sealer.open<Sealed>("registration", clientId);
    if (sealed === undefined) {
      return "it is not a client this server registered or can fetch";
    }
    if (!sealed.r.every((uri) => admitted(new URL(uri).hostname))) {
      return "its redirect URIs are not on allowed client hosts";
    }
    return {
      id: clientId,
      name: sealed.n,
      documentHost: undefined,
      redirectUris: sealed.r,
      authentication: PUBLIC,
    };
  }

  async function fetchDocument(clientId: string): Promise<Client | string | typeof BUSY> {
    const url = documentUrl(clientId);
    if (typeof url === "string") {
      return url;
    }
    if (!admitted(url.hostname)) {
      return `${url.hostname} is not an allowed client host`;
    }
    const cached = documents.get(clientId);
    if (cached !== undefined && cached.fetched + CACHE_MS > Date.now()) {
      return cached.client;
    }
    return documentFetches(
      clientId,
      (stillCurrent) => load(clientId, url, stillCurrent),
      () => recent(clientId),
    );
  }

  function recent(clientId: string): Client | typeof BUSY {
    const kept = documents.get(clientId);
    return kept !== undefined && kept.fetched + STALE_MS > Date.now() ? kept.client : BUSY;
  }

  /**
   * A failure keeps nothing, as draft 02 of Client ID Metadata Documents forbids caching error
   * responses and invalid documents (section 5.2).
   */
  async function load(
    clientId: string,
    url: URL,
    stillCurrent: () => boolean,
  ): Promise<Client | string> {
    const outcome = await fetchAndCheck(clientId, url);
    if (!stillCurrent()) {
      return outcome;
    }
    if (typeof outcome === "string") {
      documents.delete(clientId);
    } else {
      remember(documents, clientId, { client: outcome, fetched: Date.now() }, CACHE_SIZE);
    }
    return outcome;
  }

  async function download(
    url: URL,
    maxBytes: number,
  ): Promise<{ text: string } | "unfetched" | "oversize"> {
    let response: Response;
    try {
      response = await fetch(url, {
        headers: { accept: "application/json" },
        redirect: "manual",
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
    } catch {
      return "unfetched";
    }
    if (response.status !== 200) {
      await response.body?.cancel();
      return "unfetched";
    }
    let text: string | undefined;
    try {
      text = await readText(response, maxBytes);
    } catch {
      // The timeout also ends a body that stalls after the headers.
      return "unfetched";
    }
    return text === undefined ? "oversize" : { text };
  }

  async function fetchAndCheck(clientId: string, url: URL): Promise<Client | string> {
    const body = await download(url, DOCUMENT_MAX_BYTES);
    if (body === "unfetched") {
      return UNFETCHED;
    }
    if (body === "oversize") {
      return `its metadata document is over ${DOCUMENT_MAX_BYTES} bytes`;
    }
    let parsed: z.infer<typeof Document>;
    try {
      parsed = Document.parse(JSON.parse(body.text));
    } catch {
      return "its metadata document is not valid client metadata";
    }
    if (parsed.client_id !== clientId) {
      return "its metadata document names another client_id";
    }
    const authentication = authenticationOf(parsed);
    if (typeof authentication === "string") {
      return authentication;
    }
    if (!parsed.redirect_uris.every(isRedirectUri)) {
      return "its metadata document lists a redirect URI that is not https or loopback";
    }
    return {
      id: clientId,
      name: parsed.client_name,
      documentHost: url.hostname,
      redirectUris: parsed.redirect_uris,
      authentication,
    };
  }

  async function keySet(
    uri: string,
    kid: unknown,
  ): Promise<JSONWebKeySet | Unauthenticated | typeof BUSY> {
    const kept = keySets.get(uri);
    const age = kept === undefined ? Infinity : Date.now() - kept.fetched;
    if (
      kept !== undefined &&
      age < CACHE_MS &&
      (holds(kept.set, kid) || age < KEY_SET_REFETCH_MS)
    ) {
      return kept.set;
    }
    return keySetFetches(
      uri,
      async (stillCurrent) => {
        const outcome = await fetchKeySet(new URL(uri));
        if (stillCurrent() && "keys" in outcome) {
          remember(keySets, uri, { set: outcome, fetched: Date.now() }, CACHE_SIZE);
        }
        return outcome;
      },
      () => {
        const recent = keySets.get(uri);
        return recent !== undefined &&
          recent.fetched + STALE_MS > Date.now() &&
          holds(recent.set, kid)
          ? recent.set
          : BUSY;
      },
    );
  }

  async function fetchKeySet(url: URL): Promise<JSONWebKeySet | Unauthenticated> {
    const body = await download(url, KEY_SET_MAX_BYTES);
    if (body === "unfetched") {
      return { unreachable: "the client's key set could not be fetched" };
    }
    if (body === "oversize") {
      return { refused: `the client's key set is over ${KEY_SET_MAX_BYTES} bytes` };
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(body.text);
    } catch {
      parsed = undefined;
    }
    return signingKeys(parsed) ?? { refused: "the client's key set has no signing key" };
  }

  return {
    resolve,

    async authenticate(clientId, assertion) {
      const client = await resolve(clientId);
      if (client === BUSY) {
        return BUSY;
      }
      if (typeof client === "string") {
        return client === UNFETCHED
          ? { unreachable: "the client's metadata document could not be fetched" }
          : { refused: `the server refuses the client: ${client}` };
      }
      const { authentication } = client;
      if (authentication.method !== "private_key_jwt") {
        return { refused: "the client's metadata document no longer declares private_key_jwt" };
      }
      const keys =
        "set" in authentication.keys
          ? authentication.keys.set
          : await keySet(authentication.keys.uri, peek(assertion)?.kid);
      if (keys === BUSY || !("keys" in keys)) {
        return keys;
      }
      return verifyAssertion(assertion, { clientId, keys, alg: authentication.alg, audiences });
    },

    async register(metadata: unknown): Promise<Registered> {
      const parsed = Registration.safeParse(metadata);
      if (!parsed.success) {
        return {
          ok: false,
          error: "invalid_client_metadata",
          description: `Send redirect_uris, 1 to ${REGISTERED_REDIRECTS} of them, each at most ${REDIRECT_MAX_LENGTH} characters, and optionally client_name, at most ${NAME_MAX_LENGTH}`,
        };
      }
      const { client_name, redirect_uris, token_endpoint_auth_method } = parsed.data;
      if (!METHODS_REGISTERED_AS_NONE.has(token_endpoint_auth_method ?? "none")) {
        return {
          ok: false,
          error: "invalid_client_metadata",
          description:
            "This server registers public clients only, which use token_endpoint_auth_method none. A client with keys can instead use, as its client_id, the URL of a metadata document that declares private_key_jwt",
        };
      }
      if (!redirect_uris.every(isRedirectUri)) {
        return {
          ok: false,
          error: "invalid_redirect_uri",
          description: "Redirect URIs must be https, or http on localhost, without a fragment",
        };
      }
      if (!redirect_uris.every((uri) => admitted(new URL(uri).hostname))) {
        return {
          ok: false,
          error: "invalid_redirect_uri",
          description: "Redirect URIs must be on allowed client hosts",
        };
      }
      const sealed: Sealed = {
        r: redirect_uris,
        ...(client_name === undefined ? {} : { n: client_name }),
      };
      return {
        ok: true,
        body: {
          client_id: await sealer.seal("registration", sealed),
          client_id_issued_at: Math.floor(Date.now() / 1000),
          redirect_uris,
          ...(client_name === undefined ? {} : { client_name }),
          token_endpoint_auth_method: "none",
          grant_types: ["authorization_code", "refresh_token"],
          response_types: ["code"],
        },
      };
    },
  };
}

/**
 * Whether `requested` is `registered`, exactly, or the same loopback URI on another port, which
 * RFC 8252 asks for: Claude Code and Codex listen on a random port.
 */
export function redirectMatches(registered: string, requested: string): boolean {
  if (registered === requested) {
    return true;
  }
  let a: URL;
  let b: URL;
  try {
    a = new URL(registered);
    b = new URL(requested);
  } catch {
    return false;
  }
  return (
    a.protocol === "http:" &&
    LOOPBACK.has(a.hostname) &&
    b.protocol === a.protocol &&
    b.hostname === a.hostname &&
    b.pathname === a.pathname &&
    b.search === a.search &&
    b.hash === "" &&
    b.username === "" &&
    b.password === ""
  );
}

type SharedFetches<T> = <F>(
  key: string,
  start: (stillCurrent: () => boolean) => Promise<T>,
  whenSlotsFullOrLate: () => F,
) => Promise<T | F>;

function createSharedFetches<T>(slots: number): SharedFetches<T> {
  const flights = new Map<string, { outcome: Promise<T>; until: number }>();
  return async (key, start, whenSlotsFullOrLate) => {
    const now = Date.now();
    let flight = flights.get(key);
    if (flight === undefined || flight.until <= now) {
      let running = 0;
      for (const other of flights.values()) {
        if (other.until > now) {
          running++;
        }
      }
      if (running >= slots) {
        return whenSlotsFullOrLate();
      }
      const stillCurrent = () => flights.get(key) === started;
      const started = { outcome: start(stillCurrent), until: now + FLIGHT_MS };
      const land = () => {
        if (stillCurrent()) {
          flights.delete(key);
        }
      };
      started.outcome.then(land, land);
      flights.delete(key);
      if (flights.size >= CACHE_SIZE) {
        forgetOldestExpired(flights, now);
      }
      flights.set(key, started);
      flight = started;
    }
    return outcomeWithin(flight.outcome, flight.until - now, whenSlotsFullOrLate);
  };
}

function forgetOldestExpired(flights: Map<string, { until: number }>, now: number): void {
  for (const [key, flight] of flights) {
    if (flight.until <= now) {
      flights.delete(key);
      return;
    }
  }
}

function outcomeWithin<T, F>(outcome: Promise<T>, ms: number, late: () => F): Promise<T | F> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const lapsed = new Promise<F>((resolve) => {
    timer = setTimeout(() => resolve(late()), ms);
  });
  return Promise.race([outcome, lapsed]).finally(() => clearTimeout(timer));
}

function remember<V>(map: Map<string, V>, key: string, value: V, size: number): void {
  map.delete(key);
  for (const oldest of map.keys()) {
    if (map.size < size) {
      break;
    }
    map.delete(oldest);
  }
  map.set(key, value);
}

const PUBLIC: ClientAuthentication = { method: "none" };

/**
 * Draft 02 of Client ID Metadata Documents forbids shared secrets, and the server checks nothing
 * else.
 */
function authenticationOf(document: z.infer<typeof Document>): ClientAuthentication | string {
  const method = document.token_endpoint_auth_method;
  if (method === undefined || method === "none") {
    return PUBLIC;
  }
  if (method !== "private_key_jwt") {
    return "its metadata document asks for a token_endpoint_auth_method other than none and private_key_jwt";
  }
  const alg = document.token_endpoint_auth_signing_alg;
  if (alg !== undefined && !isSigningAlg(alg)) {
    return "its metadata document asks for a token_endpoint_auth_signing_alg other than RS256, PS256 or ES256";
  }
  const { jwks, jwks_uri } = document;
  if (jwks !== undefined && jwks_uri !== undefined) {
    return "its metadata document gives both jwks and jwks_uri";
  }
  if (jwks_uri !== undefined) {
    const url = typeof jwks_uri === "string" ? keySetUrl(jwks_uri) : undefined;
    if (url === undefined) {
      return "its metadata document gives a jwks_uri that is not a public https URL";
    }
    return { method, keys: { uri: url.href }, alg };
  }
  if (jwks === undefined) {
    return "its metadata document declares private_key_jwt without jwks or jwks_uri";
  }
  const set = signingKeys(jwks);
  return set === undefined
    ? "its metadata document gives no signing key in jwks"
    : { method, keys: { set }, alg };
}

function holds(set: JSONWebKeySet, kid: unknown): boolean {
  return kid === undefined || set.keys.some((key) => key.kid === kid);
}

function signingKeys(value: unknown): JSONWebKeySet | undefined {
  const parsed = KeySet.safeParse(value);
  if (!parsed.success) {
    return undefined;
  }
  const keys = parsed.data.keys.filter(({ use }) => use === undefined || use === "sig");
  return keys.length === 0 ? undefined : { keys };
}

const METHODS_REGISTERED_AS_NONE: ReadonlySet<string> = new Set([
  "none",
  "client_secret_basic",
  "client_secret_post",
]);

export function allowsRedirect(client: Client, requested: string): boolean {
  return client.redirectUris.some((registered) => redirectMatches(registered, requested));
}

function isRedirectUri(uri: string): boolean {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return false;
  }
  if (url.hash !== "" || url.username !== "" || url.password !== "") {
    return false;
  }
  return url.protocol === "https:" || (url.protocol === "http:" && LOOPBACK.has(url.hostname));
}

function documentUrl(clientId: string): URL | string {
  let url: URL;
  try {
    url = new URL(clientId);
  } catch {
    return "it is not a URL";
  }
  if (url.href !== clientId) {
    return "its URL is not in normalized form";
  }
  if (url.pathname === "/") {
    return "its URL has no path";
  }
  if (!hasNoPortCredentialsOrFragment(url)) {
    return "its URL carries a port, credentials or a fragment";
  }
  return isNonLocalDomainName(url.hostname) ? url : "its URL does not name a public host";
}

function keySetUrl(uri: string): URL | undefined {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return undefined;
  }
  return url.protocol === "https:" &&
    hasNoPortCredentialsOrFragment(url) &&
    isNonLocalDomainName(url.hostname)
    ? url
    : undefined;
}

function hasNoPortCredentialsOrFragment(url: URL): boolean {
  return url.port === "" && url.username === "" && url.password === "" && url.hash === "";
}

function isNonLocalDomainName(host: string): boolean {
  return (
    host.includes(".") &&
    !host.startsWith("[") &&
    !/^[\d.]+$/.test(host) &&
    !/\.(localhost|local|internal|home\.arpa|localdomain)$/.test(host)
  );
}
