import { getOAuthProtectedResourceMetadataUrl } from "@modelcontextprotocol/server";

/** Chrome caps the age of a cached preflight at two hours. */
export const CORS_MAX_AGE = "7200";

export function openPreflight(request: Request, methods: string): Response {
  const requested = request.headers.get("access-control-request-headers");
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": methods,
      ...(requested === null ? {} : { "Access-Control-Allow-Headers": requested }),
      "Access-Control-Max-Age": CORS_MAX_AGE,
    },
  });
}

export function methodNotAllowed(methods: string): Response {
  return new Response(null, { status: 405, headers: { Allow: methods } });
}

export function publicDocument(request: Request, body: unknown): Response {
  if (request.method === "OPTIONS") {
    return openPreflight(request, "GET, HEAD");
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    return methodNotAllowed("GET, HEAD");
  }
  const response = Response.json(body, { headers: { "Access-Control-Allow-Origin": "*" } });
  return request.method === "HEAD" ? new Response(null, response) : response;
}

export async function readText(
  message: Request | Response,
  maxBytes: number,
): Promise<string | undefined> {
  if (Number(message.headers.get("content-length")) > maxBytes) {
    await message.body?.cancel();
    return undefined;
  }
  if (message.body === null) {
    return "";
  }
  const reader: ReadableStreamDefaultReader<Uint8Array> = message.body.getReader();
  const decoder = new TextDecoder();
  let received = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      return text + decoder.decode();
    }
    received += value.byteLength;
    if (received > maxBytes) {
      await reader.cancel();
      return undefined;
    }
    text += decoder.decode(value, { stream: true });
  }
}

export function comparablePath(path: string): string {
  return path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
}

export interface PublicPaths {
  resource: string;
  origin: string;
  endpoint: string;
  resourceMetadata: { atRoot: string; inMount: string };
  /**
   * The authorization server metadata of an issuer with a path, at every URL the 2026-07-28 spec has
   * clients try: RFC 8414's path-inserted one, then OpenID Connect's path-inserted and path-appended
   * ones.
   */
  authorizationServerMetadata: ReadonlyArray<string>;
  authorize: string;
  callback: string;
  token: string;
  register: string;
  /** Upload links are this path followed by their token. */
  uploads: string;
}

export function publicPaths(publicUrl: URL): PublicPaths {
  const path = comparablePath(publicUrl.pathname);
  const base = path === "/" ? "" : path;
  return {
    resource: publicUrl.origin + base,
    origin: publicUrl.origin,
    endpoint: base || "/",
    resourceMetadata: {
      atRoot: new URL(getOAuthProtectedResourceMetadataUrl(publicUrl)).pathname,
      inMount: `${base}/.well-known/oauth-protected-resource`,
    },
    authorizationServerMetadata: [
      `/.well-known/oauth-authorization-server${base}`,
      `/.well-known/openid-configuration${base}`,
      `${base}/.well-known/openid-configuration`,
    ],
    authorize: `${base}/oauth/authorize`,
    callback: `${base}/oauth/redmine/callback`,
    token: `${base}/oauth/token`,
    register: `${base}/oauth/register`,
    uploads: `${base}/uploads/`,
  };
}
