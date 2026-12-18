import { noneListedProblem, SERVES_NO_FILES } from "./host-texts.ts";
import {
  bearerAuthChallengeResponse,
  createMcpHandler,
  isJsonContentType,
  isJSONRPCRequest,
  OAuthError,
  OAuthErrorCode,
  readRequestBody,
  validateHostHeader,
  validateOriginHeader,
  verifyBearerToken,
} from "@modelcontextprotocol/server";
import type { AuthInfo } from "@modelcontextprotocol/server";
import { createRedmine, RedmineError } from "@redmine-ts/sdk";
import type { Access, RedmineConfig } from "@redmine-ts/sdk";
import { createBodyBudget, RETRY_AFTER_SECONDS } from "./body-budget.ts";
import type { BodyRefusal } from "./body-budget.ts";
import { accessFor, scopesFor, scopesNeeded } from "./oauth/scopes.ts";
import type { Scope } from "./oauth/scopes.ts";
import { createAuthorizationServer } from "./oauth/server.ts";
import type { AuthorizationServer, RedmineOAuthOptions } from "./oauth/server.ts";
import { comparablePath, CORS_MAX_AGE, publicDocument, publicPaths } from "./oauth/web.ts";
import type { PublicPaths } from "./oauth/web.ts";
import { checkCredential } from "./redmine-key.ts";
import type { KeyVerdict } from "./redmine-key.ts";
import {
  allows,
  checkResultBytes,
  checkPlugins,
  checkTextFormatting,
  DEFAULT_RESULT_BYTES,
  forLog,
  isApiPath,
  MAX_UPLOAD_BYTES,
  noneListed,
  redactor,
  selectedTools,
} from "@redmine-ts/toolkit";
import type { Observation, Plugin, TextFormatting, UploadLinks } from "@redmine-ts/toolkit";
import { strictest } from "./access.ts";
import { createRedmineMcpServer } from "./server.ts";
import { createUploadLinks, LOCALHOST, servedUploadLinks } from "./upload-links.ts";
import type { UploadLinkIssuer, UploadLinkOptions } from "./upload-links.ts";
import { withUserAgent } from "./user-agent.ts";

export const API_KEY_HEADER = "X-Redmine-API-Key";

const CORS_ALLOW_HEADERS = [
  "Content-Type",
  "Accept",
  "MCP-Protocol-Version",
  "Mcp-Method",
  "Mcp-Name",
  "Authorization",
  API_KEY_HEADER,
].join(", ");

/** What a token stands for, as a verifier resolves it. */
export interface BearerGrant {
  /** The credential the server sends to Redmine for the token's requests. Never the token itself. */
  credential: { bearer: string } | { apiKey: string };
  /**
   * Granted scopes: redmine:read, redmine:write, redmine:delete. Each includes the ones before it,
   * and the highest decides the access mode, capped by the handler's own.
   */
  scopes: ReadonlyArray<string>;
  /**
   * Whether the token's Redmine user was an admin when they signed in. false leaves the tools that need
   * an admin key out of tools/list. Left out, every tool is listed.
   */
  admin?: boolean;
  /** The resource the token was issued for. Anything but the handler's publicUrl is refused. */
  resource: string;
  /** Seconds since the epoch. */
  expiresAt: number;
  clientId: string;
}

/** Accepts bearer tokens from an authorization server. */
export interface BearerVerifier {
  /** The issuer of the authorization server, listed in the protected resource metadata. */
  issuer: string;
  /**
   * The token's grant, or undefined for a token that is forged, expired or not this verifier's. It
   * rejects when it cannot tell, which answers 503.
   */
  verify(token: string): Promise<BearerGrant | undefined>;
}

export interface RedmineMcpHandlerOptions extends Omit<RedmineConfig, "auth"> {
  /**
   * Origins a browser page may call the handler from. An entry is a hostname, matched as the MCP SDK
   * matches it: any scheme and port, or an origin such as `https://app.example.com`, matched exactly.
   * An allowed request gets the CORS headers a browser needs to read the response. Another Origin gets
   * 403. A request without Origin, as non-browser clients send it, passes without CORS headers. A
   * `*` throws when the handler is created, as `--allow-origin` refuses it. Default: none.
   */
  allowedOrigins?: ReadonlyArray<string>;
  /**
   * Hostnames the Host header may name, against DNS rebinding. Set it when listening on loopback, or
   * when you know every name clients reach the handler by. Each entry matches one name exactly, and a
   * `*` throws when the handler is created, as `--allow-host` refuses it.
   */
  allowedHosts?: ReadonlyArray<string>;
  /**
   * Requests the MCP SDK rejects and failures outside a tool result. A failure arrives with the
   * credential of its request replaced when that credential has 20 characters or more.
   */
  onError?: (error: Error) => void;
  /**
   * The public URL of the MCP endpoint, such as `https://mcp.example.com/mcp` or
   * `https://redmine.example.com/mcp`: the OAuth resource identifier and the audience tokens must
   * name. With it, the handler serves that path and the OAuth paths derived from it, wherever the
   * request comes from, and answers 404 for any other path. Without it, every path is the endpoint.
   * Required with `oauth` and `verifier`, and then https, except on localhost.
   */
  publicUrl?: string;
  /**
   * The built-in OAuth authorization server, which signs people in through Redmine's own OAuth
   * (Redmine 6.1+). It serves its endpoints under publicUrl and accepts the tokens it issues.
   */
  oauth?: RedmineOAuthOptions;
  /**
   * Accepts `Authorization: Bearer` tokens from an authorization server elsewhere, instead of
   * `oauth`. With either, a request with neither a token nor the X-Redmine-API-Key header gets a 401
   * that points clients to the protected resource metadata.
   */
  verifier?: BearerVerifier;
  /**
   * The most bytes of buffer the handler holds at once for request bodies while they arrive, across
   * requests, not counting each body's first 64 KiB, so small requests never meet it. A body's buffer
   * doubles up to 1 MiB as it grows, then grows 1 MiB at a time, and ends at its exact size when its
   * Content-Length is truthful, so a body at the 6.7 MiB limit is charged in full once it passes
   * 6 MiB. Default 32 MiB, which lets four such bodies arrive at once. A body that needs room the
   * others hold takes it from bodies that have not grown by 128 KiB in 5 seconds, which get 408; when
   * that is not enough, it gets 503 with Retry-After, even partway through its body. A budget under
   * about 6.7 MiB lowers the largest body accepted to the budget plus 64 KiB, and 0 answers 413 to any
   * body over 64 KiB. It bounds bodies while they arrive, not the memory a tool call then takes to
   * send an upload to Redmine.
   */
  maxBodyBytesInFlight?: number;
  /**
   * How long a request's body may take to arrive, in milliseconds, counted from when the handler
   * starts reading it. A body still arriving then gets 408. The handler reads and drops the rest for
   * 5 seconds and then stops reading it, and the server closes the connection after its own idle
   * timeout, such as Node's keepAliveTimeout. Default 300000, Node's own request timeout, which Bun
   * and Workers do not have. A body at the 6.7 MiB limit takes about 56 seconds at 1 Mbit/s. Response
   * streams are not timed.
   */
  bodyTimeoutMs?: number;
  /** The result budget of every request's server, as `maxResultBytes` of createRedmineMcpServer. */
  maxResultBytes?: number;
  /**
   * The groups and tools every request's server lists, as `tools` of createRedmineMcpServer. An
   * unknown name throws a TypeError when you create the handler.
   */
  tools?: ReadonlyArray<string>;
  /**
   * Redmine's Text formatting setting, as `textFormatting` of createRedmineMcpServer. An
   * unknown value throws a TypeError when you create the handler.
   */
  textFormatting?: TextFormatting;
  /**
   * The Redmine plugins every request's server adds tools for, as `plugins` of
   * createRedmineMcpServer. An unknown name throws a TypeError when you create the handler.
   */
  plugins?: ReadonlyArray<Plugin>;
  /**
   * Settings of attachments_upload_link, which hands out one-time URLs at `<publicUrl>/uploads/` that
   * stream a file to Redmine as the caller who asked for them. It is listed when publicUrl is https,
   * or http on localhost, and these settings throw a TypeError without such a publicUrl.
   */
  uploadLinks?: UploadLinkOptions;
}

type RequestAuth =
  | {
      readonly kind: "key";
      readonly auth: { apiKey: string };
      readonly access: Access;
      readonly admin?: boolean;
      readonly check: () => Promise<KeyVerdict>;
    }
  | {
      readonly kind: "bearer";
      readonly auth: BearerGrant["credential"];
      readonly access: Access;
      readonly admin?: boolean;
      readonly observe: (observation: Observation) => void;
    };

function withRequestAuth(authInfo: AuthInfo, redmine: RequestAuth): AuthInfo {
  return { ...authInfo, extra: { redmine } };
}

function requestAuthOf(authInfo: AuthInfo | undefined): RequestAuth {
  const redmine = authInfo?.extra?.redmine;
  if (!isRequestAuth(redmine)) {
    throw new TypeError("The request carries no Redmine credentials");
  }
  return redmine;
}

function isRequestAuth(value: unknown): value is RequestAuth {
  return (
    typeof value === "object" &&
    value !== null &&
    "kind" in value &&
    (value.kind === "key" || value.kind === "bearer")
  );
}

const ANSWERS_BY_ADMIN_RIGHTS = new Set(["initialize", "server/discover", "tools/list"]);

const ORIGIN_SCHEME = /^https?:\/\//i;

/** RFC 6750's credentials: the scheme in any case, spaces, one b64token, nothing else. */
const BEARER = /^Bearer +([\w.~+/-]+=*)$/i;

export function isOrigin(value: string): boolean {
  try {
    return ORIGIN_SCHEME.test(value) && new URL(value).origin === value;
  } catch {
    return false;
  }
}

/**
 * A fetch handler for the 2026-07-28 protocol and, statelessly, the 2025 revisions. It answers 401
 * without an X-Redmine-API-Key header or, with a verifier, a valid bearer token, and checks Host and
 * Origin before that. For an allowed Origin it answers the CORS preflight and adds CORS headers to
 * every response.
 */
export function createRedmineMcpHandler(
  options: RedmineMcpHandlerOptions,
): (request: Request) => Promise<Response> {
  const { allowedOrigins = [], allowedHosts, onError, publicUrl, oauth, ...rest } = options;
  const {
    verifier: external,
    maxBodyBytesInFlight = 32 * 1024 * 1024,
    bodyTimeoutMs = 300_000,
    maxResultBytes = DEFAULT_RESULT_BYTES,
    tools,
    textFormatting,
    plugins,
    uploadLinks,
    ...config
  } = rest;
  validateRedmineConfig(config);
  checkResultBytes(maxResultBytes);
  checkTextFormatting(textFormatting);
  checkPlugins(plugins);
  const access = config.access ?? "full";
  if (oauth !== undefined && external !== undefined) {
    throw new TypeError("oauth and verifier exclude each other: use one authorization server");
  }
  const authorizing = oauth !== undefined || external !== undefined;
  const paths =
    publicUrl === undefined ? undefined : publicPaths(resourceUrl(publicUrl, authorizing));
  if (authorizing && paths === undefined) {
    throw new TypeError(
      "oauth and verifier need publicUrl, the URL clients reach the MCP endpoint at",
    );
  }
  const served = servedUploadLinks(publicUrl, uploadLinks?.maxBytes);
  const links =
    paths &&
    served &&
    createUploadLinks(
      { ...uploadLinks, ...served },
      { prefix: paths.origin + paths.uploads, config, timeoutMs: bodyTimeoutMs, onError },
    );
  if (uploadLinks !== undefined && links === undefined) {
    throw new TypeError("uploadLinks needs a publicUrl that is https, or http on localhost");
  }
  const selected = selectedTools(tools);
  const none =
    selected && noneListed(selected, access, config.version, { uploadLinks: links, plugins });
  if (none !== undefined) {
    const remedies = {
      plugin: "Add it to the plugins option.",
      filesDir: SERVES_NO_FILES,
      uploadLinks: "Set publicUrl to an https URL, or an http URL on localhost.",
    };
    throw new TypeError(`tools selects ${noneListedProblem(none, remedies)}`);
  }
  const authorizationServer: AuthorizationServer | undefined =
    oauth &&
    paths &&
    createAuthorizationServer(oauth, {
      paths,
      baseUrl: config.baseUrl,
      fetch: withUserAgent(config.fetch),
      version: config.version,
      access,
      onError,
    });
  const verifier = external ?? authorizationServer?.verifier;
  // URL parsing keeps a `*` in a hostname, so a wildcard would pass as a name and match only itself.
  if (allowedOrigins.some((entry) => entry.includes("*"))) {
    throw new TypeError("allowedOrigins does not support wildcards: list each hostname or origin");
  }
  if (allowedHosts?.some((entry) => entry.includes("*"))) {
    throw new TypeError("allowedHosts does not support wildcards: list each hostname");
  }
  const exactOrigins = new Set(allowedOrigins.filter((entry) => ORIGIN_SCHEME.test(entry)));
  for (const entry of exactOrigins) {
    if (!isOrigin(entry)) {
      throw new TypeError(
        `allowedOrigins entry ${entry} is not an origin: write scheme, host and optional port, such as https://app.example.com`,
      );
    }
  }
  const hostnames = allowedOrigins.filter((entry) => !exactOrigins.has(entry));
  if (paths !== undefined) {
    exactOrigins.add(paths.origin);
  }
  const hosts = allowedHosts && [...allowedHosts];
  const mcp = createMcpHandler(
    ({ authInfo }) => {
      const redmine = requestAuthOf(authInfo);
      return createRedmineMcpServer(
        { ...config, auth: redmine.auth, access: redmine.access },
        {
          maxResultBytes,
          admin: redmine.admin,
          tools,
          textFormatting,
          plugins,
          ...(links === undefined
            ? {}
            : { uploadLinks: linksFor(links, redmine, authInfo?.token ?? "") }),
          ...(redmine.kind === "bearer" ? { observe: redmine.observe } : {}),
        },
      );
    },
    { onerror: onError, maxRequestBodySize: MAX_BODY_BYTES },
  );
  const bearer =
    paths === undefined || verifier === undefined
      ? undefined
      : bearerGate(verifier, paths, access, new URL(config.baseUrl), onError);
  const bodies = createBodyBudget({
    limit: maxBodyBytesInFlight,
    timeoutMs: bodyTimeoutMs,
    maxBody: MAX_BODY_BYTES,
    free: UNAUTHENTICATED_BODY_BYTES,
  });

  async function serve(request: Request, authInfo: AuthInfo): Promise<Response> {
    const json = isJsonContentType(request.headers.get("content-type"));
    if (request.method !== "POST" || request.body === null || !json) {
      return mcp.fetch(request, { authInfo });
    }
    const body = await bodies.read(request.headers, request.body);
    if (body.kind === "json") {
      const admitted = await withAdmin(authInfo, body.value);
      if (request.signal.aborted) {
        return new Response(null, { status: 499 });
      }
      return mcp.fetch(request, { authInfo: admitted, parsedBody: body.value });
    }
    if (body.kind === "other") {
      const { url, method, headers, signal } = request;
      return mcp.fetch(new Request(url, { method, headers, signal, body: body.bytes }), {
        authInfo,
      });
    }
    const refusal = BODY_REFUSALS[body.refusal];
    if (refusal.log) {
      onError?.(new Error(refusal.log(body.limit)));
    }
    return jsonRpcError(refusal.status, refusal.message(body.limit), null, refusal);
  }

  async function endpoint(request: Request): Promise<Response> {
    const origin = request.headers.get("origin");
    const checked =
      origin !== null && exactOrigins.has(origin)
        ? undefined
        : validateOriginHeader(origin, hostnames);
    if (checked?.ok === false) {
      return refuse(request, 403, checked.message);
    }
    const cors = origin !== null && origin !== "" ? origin : undefined;
    if (cors !== undefined && isPreflight(request)) {
      return preflight(cors);
    }
    const apiKey = request.headers.get(API_KEY_HEADER)?.trim();
    let response: Response;
    if (apiKey) {
      let asked: Promise<KeyVerdict> | undefined;
      const check = () =>
        (asked ??= checkCredential(
          { ...config, auth: { apiKey } },
          { signal: request.signal, onError },
        ));
      const redmine: RequestAuth = { kind: "key", auth: { apiKey }, access, check };
      response = await dispatchOrRefuseKey(request, check, (admitted) =>
        serve(admitted, withRequestAuth({ token: apiKey, clientId: "", scopes: [] }, redmine)),
      );
    } else if (bearer === undefined) {
      response = await missingKey(request);
    } else {
      response = await bearer.serve(request, (authInfo) => serve(request, authInfo));
    }
    return cors === undefined ? response : withCors(response, cors);
  }

  return async (request) => {
    const host = hosts && validateHostHeader(request.headers.get("host"), hosts);
    if (host?.ok === false) {
      return refuse(request, 403, host.message);
    }
    if (paths === undefined) {
      return endpoint(request);
    }
    // Only the path counts: behind a proxy, the URL's origin is the server's, not the public one.
    const path = comparablePath(new URL(request.url).pathname);
    if (path === paths.endpoint) {
      return endpoint(request);
    }
    if (links !== undefined && path.startsWith(paths.uploads)) {
      return links.serve(request, path.slice(paths.uploads.length));
    }
    const { atRoot, inMount } = paths.resourceMetadata;
    if (bearer !== undefined && (path === atRoot || path === inMount)) {
      return publicDocument(request, bearer.metadata);
    }
    return (
      (await authorizationServer?.serve(request, path)) ??
      new Response("Not Found", { status: 404 })
    );
  };
}

/** An API key reaches no Redmine before an upload, so it is checked before a link is handed out. */
function linksFor(issuer: UploadLinkIssuer, redmine: RequestAuth, presented: string): UploadLinks {
  const links = issuer.forCaller(redmine.auth, presented);
  if (redmine.kind !== "key") {
    return links;
  }
  return {
    maxBytes: links.maxBytes,
    async create(files) {
      const verdict = await redmine.check();
      if (verdict.kind === "refused") {
        throw new RedmineError({ kind: "unauthorized", status: 401 });
      }
      if (verdict.kind === "unreachable") {
        throw new RedmineError({ kind: "network", message: KEY_REFUSALS.unreachable[1] });
      }
      return links.create(files);
    },
  };
}

function validateRedmineConfig(config: RedmineConfig): void {
  createRedmine(config);
}

function resourceUrl(publicUrl: string, oauth: boolean): URL {
  const problem = publicUrlProblem(publicUrl, oauth);
  if (problem !== undefined) {
    throw new TypeError(`publicUrl ${problem}`);
  }
  return new URL(publicUrl);
}

export function publicUrlProblem(publicUrl: string, oauth: boolean): string | undefined {
  let url: URL;
  try {
    url = new URL(publicUrl);
  } catch {
    return "is not a URL";
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return "must be an http or https URL";
  }
  if (url.search !== "" || url.hash !== "" || url.username !== "" || url.password !== "") {
    return "must not carry a query, a fragment or credentials";
  }
  const localhost = LOCALHOST.has(url.hostname);
  if (oauth && url.protocol !== "https:" && !localhost) {
    return "must be https for OAuth, except on localhost";
  }
  // The metadata advertises this exact string as the resource, which clients compare as written.
  const canonical = publicPaths(url).resource;
  if (publicUrl !== canonical) {
    return `must be written as ${canonical}`;
  }
  return undefined;
}

function bearerGate(
  verifier: BearerVerifier,
  paths: PublicPaths,
  access: Access,
  redmineUrl: URL,
  onError: ((error: Error) => void) | undefined,
) {
  const resource = new URL(paths.resource);
  const resourceMetadataUrl = paths.origin + paths.resourceMetadata.inMount;
  const scopes = scopesFor(access);
  // Without any credential, the challenge names no error, as RFC 6750 asks.
  const missing = `Bearer resource_metadata="${resourceMetadataUrl}", scope="${scopes.join(" ")}"`;
  const challenge = { requiredScopes: scopes, resourceMetadataUrl };
  async function authenticate(request: Request): Promise<Bearer | Response> {
    const authorization = request.headers.get("authorization");
    if (authorization === null) {
      return Response.json(
        {
          error: OAuthErrorCode.InvalidToken,
          error_description: `Sign in with OAuth, or send the API key of a Redmine user in the ${API_KEY_HEADER} header.`,
        },
        { status: 401, headers: { "WWW-Authenticate": missing } },
      );
    }
    // One Bearer credential and nothing after it; the SDK's parser ignores trailing fields.
    const token = BEARER.exec(authorization)?.[1];
    if (token === undefined) {
      const malformed = new OAuthError(
        OAuthErrorCode.InvalidToken,
        "Send one token as Authorization: Bearer <token>",
      );
      return bearerAuthChallengeResponse(malformed, challenge);
    }
    try {
      const grant = await verifier.verify(token);
      if (grant === undefined) {
        throw new OAuthError(OAuthErrorCode.InvalidToken, "The token is invalid or has expired");
      }
      const authInfo = await verifyBearerToken(`Bearer ${token}`, {
        verifier: {
          verifyAccessToken: async () => ({
            token,
            clientId: grant.clientId,
            scopes: [...grant.scopes],
            expiresAt: grant.expiresAt,
            resource: new URL(grant.resource),
          }),
        },
        expectedResource: resource,
        resourceMetadataUrl,
      });
      const granted = accessFor(grant.scopes);
      if (granted !== undefined) {
        return {
          authInfo,
          auth: grant.credential,
          access: strictest(access, granted),
          admin: grant.admin,
        };
      }
      const insufficient = new OAuthError(
        OAuthErrorCode.InsufficientScope,
        `The token grants none of ${scopes.join(", ")}`,
      );
      return bearerAuthChallengeResponse(insufficient, challenge);
    } catch (error) {
      if (error instanceof OAuthError) {
        return bearerAuthChallengeResponse(error, challenge);
      }
      onError?.(forLog(error, redactor({ bearer: token })));
      return Response.json(
        {
          error: "temporarily_unavailable",
          error_description: "Tokens cannot be checked right now. Try again in a moment.",
        },
        { status: 503 },
      );
    }
  }
  return {
    metadata: {
      resource: paths.resource,
      authorization_servers: [verifier.issuer],
      scopes_supported: scopes,
      bearer_methods_supported: ["header"],
      resource_name: "Redmine",
    },
    async serve(
      request: Request,
      dispatch: (authInfo: AuthInfo) => Promise<Response>,
    ): Promise<Response> {
      const bearer = await authenticate(request);
      if (bearer instanceof Response) {
        return bearer;
      }
      const seen: Array<Observation> = [];
      const redmine: RequestAuth = {
        kind: "bearer",
        auth: bearer.auth,
        access: bearer.access,
        admin: bearer.admin,
        observe: (observation) => void seen.push(observation),
      };
      let response: Response;
      try {
        response = await bufferEventStream(
          request,
          await dispatch(withRequestAuth(bearer.authInfo, redmine)),
        );
      } catch (error) {
        onError?.(forLog(error, redactor(bearer.auth, { bearer: bearer.authInfo.token })));
        return new Response(null, { status: 500 });
      }
      const outcome = verdict(seen, access, redmineUrl);
      if (outcome.kind === "pass") {
        return response;
      }
      if (outcome.kind === "invalid_token") {
        return bearerAuthChallengeResponse(
          new OAuthError(OAuthErrorCode.InvalidToken, REVOKED),
          challenge,
        );
      }
      const insufficient = new OAuthError(
        OAuthErrorCode.InsufficientScope,
        `This request needs ${outcome.scopes.at(-1)}, which the sign-in did not grant. Sign in again and allow it.`,
      );
      return bearerAuthChallengeResponse(insufficient, {
        requiredScopes: [...outcome.scopes],
        resourceMetadataUrl,
      });
    },
  };
}

interface Bearer {
  readonly authInfo: AuthInfo;
  readonly auth: BearerGrant["credential"];
  readonly access: Access;
  readonly admin: boolean | undefined;
}

async function withAdmin(authInfo: AuthInfo, body: unknown): Promise<AuthInfo> {
  const redmine = requestAuthOf(authInfo);
  if (redmine.kind !== "key") {
    return authInfo;
  }
  const lists = [body]
    .flat()
    .some((message) => isJSONRPCRequest(message) && ANSWERS_BY_ADMIN_RIGHTS.has(message.method));
  if (!lists) {
    return authInfo;
  }
  const verdict = await redmine.check();
  if (verdict.kind !== "ok") {
    return authInfo;
  }
  return withRequestAuth(authInfo, { ...redmine, admin: verdict.admin });
}

type Verdict =
  | { readonly kind: "pass" }
  | { readonly kind: "invalid_token" }
  | { readonly kind: "insufficient_scope"; readonly scopes: readonly [Scope, ...Array<Scope>] };

const REVOKED = "Redmine no longer accepts this sign-in. Sign in again.";

/**
 * A subscriptions/listen stream may never end, so it passes on as it is. From 2026-07-28 on, the SDK
 * refuses a request whose Mcp-Method header and body differ.
 */
async function bufferEventStream(request: Request, response: Response): Promise<Response> {
  const version = request.headers.get("mcp-protocol-version") ?? "";
  const listens = request.headers.get("mcp-method") === "subscriptions/listen";
  if (listens && version >= "2026-07-28") {
    return response;
  }
  const type = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (type !== "text/event-stream" || response.body === null) {
    return response;
  }
  return new Response(await response.arrayBuffer(), response);
}

function verdict(seen: ReadonlyArray<Observation>, serverAccess: Access, redmineUrl: URL): Verdict {
  const exchanges = seen.filter((observation) => observation.kind === "exchange");
  // The client retries a refused request after signing in again: a write Redmine applied would run twice.
  if (exchanges.some((exchange) => exchange.method !== "GET" && mayHaveApplied(exchange.status))) {
    return { kind: "pass" };
  }
  if (exchanges.some((exchange) => refusedCredential(exchange, redmineUrl))) {
    return { kind: "invalid_token" };
  }
  const needed = seen.flatMap((observation) =>
    observation.kind === "refused" && allows(serverAccess, observation.tier)
      ? [scopesNeeded(observation.tier)]
      : [],
  );
  if (needed.length === 0) {
    return { kind: "pass" };
  }
  const scopes = needed.reduce((most, next) => (next.length > most.length ? next : most));
  return { kind: "insufficient_scope", scopes };
}

/** A 401 from Redmine's API. A redirect can lead a download to storage elsewhere, whose 401 is not about the sign-in. */
function refusedCredential(
  exchange: Extract<Observation, { kind: "exchange" }>,
  redmineUrl: URL,
): boolean {
  if (exchange.status !== 401 || !isApiPath(exchange.url)) {
    return false;
  }
  const url = new URL(exchange.url, redmineUrl);
  const base = redmineUrl.pathname.endsWith("/") ? redmineUrl.pathname : `${redmineUrl.pathname}/`;
  return url.origin === redmineUrl.origin && url.pathname.startsWith(base);
}

/** Redmine applies nothing it refuses with a 4xx; without an answer, or yet, it may have. */
function mayHaveApplied(status: number | undefined): boolean {
  return status === undefined || status < 400 || status >= 500;
}

function isPreflight(request: Request): boolean {
  return request.method === "OPTIONS" && request.headers.has("access-control-request-method");
}

function preflight(origin: string): Response {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST",
      "Access-Control-Allow-Headers": CORS_ALLOW_HEADERS,
      "Access-Control-Max-Age": CORS_MAX_AGE,
      Vary: "Origin",
    },
  });
}

function withCors(response: Response, origin: string): Response {
  const wrapped = new Response(response.body, response);
  wrapped.headers.set("Access-Control-Allow-Origin", origin);
  wrapped.headers.set("Access-Control-Expose-Headers", "WWW-Authenticate, Retry-After");
  wrapped.headers.append("Vary", "Origin");
  return wrapped;
}

const UNAUTHENTICATED_BODY_BYTES = 64 * 1024;
const UNAUTHENTICATED_BODY_WAIT_MS = 1000;
const JSON_RPC_ENVELOPE_BYTES = 64 * 1024;
const MAX_BODY_BYTES = Math.ceil(MAX_UPLOAD_BYTES / 3) * 4 + JSON_RPC_ENVELOPE_BYTES;

interface Refusal {
  readonly status: number;
  readonly code?: number;
  readonly message: (limit: number) => string;
  readonly log?: (limit: number) => string;
  readonly retryAfter?: number;
}

const tooLarge = (limit: number): string =>
  `Payload Too Large: Request body must not exceed ${limit} bytes`;

const tooSlow = (ms: number): string =>
  `The request body took longer than ${ms / 1000} seconds to arrive.`;

const BODY_REFUSALS: Record<BodyRefusal, Refusal> = {
  length: { status: 413, message: tooLarge },
  too_large: { status: 413, message: tooLarge },
  over_budget: {
    status: 503,
    message: () =>
      "The server is holding as many large requests as it can at once. Try again in a few seconds.",
    log: (limit) => `Refused a large request with 503: bodies in flight hold all ${limit} bytes`,
    retryAfter: RETRY_AFTER_SECONDS,
  },
  stalled: {
    status: 408,
    message: () =>
      "The request body stopped arriving while other requests needed the memory it held. Send it again.",
    log: () => "Dropped a stalled request body with 408 to make room for another",
  },
  late: { status: 408, message: tooSlow, log: tooSlow },
  unreadable: {
    status: 400,
    code: -32_700,
    message: () => "Parse error: the request body could not be read",
  },
};

const KEY_REFUSALS = {
  refused: [401, `Redmine does not accept the API key in the ${API_KEY_HEADER} header.`],
  unreachable: [503, "Redmine did not answer when asked about the API key. Try again in a moment."],
} as const satisfies Record<Exclude<KeyVerdict["kind"], "ok">, readonly [number, string]>;

/** The source is never cancelled: on Node that destroys the socket before the answer is written. */
async function dispatchOrRefuseKey(
  request: Request,
  check: () => Promise<KeyVerdict>,
  dispatch: (request: Request) => Promise<Response>,
): Promise<Response> {
  const source = request.body;
  if (source === null) {
    return dispatch(request);
  }
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let received = 0;
  let asked: Promise<KeyVerdict> | undefined;
  let verdict: KeyVerdict | undefined;
  let answered = false;
  let body!: ReadableStreamDefaultController<Uint8Array>;
  const ask = (): Promise<KeyVerdict> | undefined =>
    answered
      ? asked
      : (asked ??= check().then((answer) => {
          verdict = answer;
          if (answer.kind !== "ok") {
            body.error(new Error(`Redmine answered ${answer.kind} for the API key`));
          }
          return answer;
        }));
  const stream = new ReadableStream<Uint8Array>(
    {
      start: (controller) => void (body = controller),
      async pull() {
        if (reader === undefined) {
          reader = source.getReader();
          timer = setTimeout(() => void ask(), UNAUTHENTICATED_BODY_WAIT_MS);
        }
        const chunk = await reader.read();
        if (!chunk.done) {
          received += chunk.value.byteLength;
        }
        if (asked !== undefined || received > UNAUTHENTICATED_BODY_BYTES) {
          if ((await ask())?.kind !== "ok") {
            return;
          }
        }
        if (chunk.done) {
          clearTimeout(timer);
          body.close();
        } else {
          body.enqueue(chunk.value);
        }
      },
      cancel: (reason) => {
        clearTimeout(timer);
        return (reader ?? source).cancel(reason);
      },
    },
    { highWaterMark: 0 },
  );
  const response = await dispatch(
    new Request(request, { method: request.method, body: stream, duplex: "half" }),
  );
  answered = true;
  clearTimeout(timer);
  if (verdict === undefined || verdict.kind === "ok") {
    return response;
  }
  const [status, message] = KEY_REFUSALS[verdict.kind];
  return jsonRpcError(status, message, null);
}

async function requestId(request: Request): Promise<string | number | null> {
  const length = Number(request.headers.get("content-length"));
  if (!(length > 0 && length <= UNAUTHENTICATED_BODY_BYTES)) {
    return null;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), UNAUTHENTICATED_BODY_WAIT_MS);
  });
  try {
    const body = await Promise.race([readRequestBody(request, UNAUTHENTICATED_BODY_BYTES), late]);
    if (body === null || body.tooLarge) {
      return null;
    }
    const message: unknown = JSON.parse(body.text);
    return isJSONRPCRequest(message) ? message.id : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function refuse(request: Request, status: number, message: string): Promise<Response> {
  return jsonRpcError(status, message, await requestId(request));
}

function jsonRpcError(
  status: number,
  message: string,
  id: string | number | null,
  { code = -32_000, retryAfter }: Partial<Refusal> = {},
): Response {
  const headers = new Headers();
  if (retryAfter !== undefined) {
    headers.set("Retry-After", String(retryAfter));
  }
  return Response.json({ jsonrpc: "2.0", error: { code, message }, id }, { status, headers });
}

/** No WWW-Authenticate: no scheme names a custom header, and a Bearer challenge sends clients to OAuth. */
function missingKey(request: Request): Promise<Response> {
  return refuse(
    request,
    401,
    `Send the API key of a Redmine user in the ${API_KEY_HEADER} header. Redmine shows it under My account, API access key.`,
  );
}
