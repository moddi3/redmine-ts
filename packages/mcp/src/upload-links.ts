import { createRedmine, RedmineError } from "@redmine-ts/sdk";
import type { RedmineConfig } from "@redmine-ts/sdk";
import { forLog, MAX_UPLOAD_BYTES, redactor } from "@redmine-ts/toolkit";
import type { UploadLinkFile, UploadLinks } from "@redmine-ts/toolkit";
import { linger } from "./body-budget.ts";
import { base64url, fromBase64url, nowSeconds, randomToken, sha256 } from "./oauth/seal.ts";
import { methodNotAllowed } from "./oauth/web.ts";
import { withUserAgent } from "./user-agent.ts";

/**
 * Where the HTTP handler keeps upload links until they are used or expire. A record is sealed with a
 * key derived from its link, which the store never sees, so the store holds no usable credential.
 * Every instance that serves the same publicUrl must share one store, and `take` must be atomic across
 * all of them: of two calls for one key at once, at most one gets the record.
 */
export interface UploadLinkStore {
  put(key: string, record: string, ttlSeconds: number): Promise<void>;
  /** Removes and returns the record under `key`, or undefined when there is none or it expired. */
  take(key: string): Promise<string | undefined>;
}

export interface UploadLinkOptions {
  /**
   * Default `memoryUploadLinkStore()`, which suits a single process, as the CLI runs. On Workers, pass a
   * store on a Durable Object, or a link can reach an isolate that never saw it.
   */
  store?: UploadLinkStore;
  /** The most bytes one link accepts. Default 5 MiB, Redmine's default attachment size limit. */
  maxBytes?: number;
  /** How long a link works, in seconds, from 1 to 3600. Default 300. */
  ttlSeconds?: number;
}

type Credential = { apiKey: string } | { bearer: string };

interface LinkRecord {
  credential: Credential;
  caller: string;
  file: UploadLinkFile;
  expiresAt: number;
}

export interface UploadLinkIssuer {
  readonly maxBytes: number;
  forCaller(credential: Credential, presented: string): UploadLinks;
  serve(request: Request, token: string): Promise<Response>;
}

export const DEFAULT_UPLOAD_LINK_SECONDS = 300;
export const MAX_UPLOAD_LINK_SECONDS = 3600;
const MAX_MEMORY_LINKS = 10_000;
const MAX_LINKS_PER_CREDENTIAL = 100;
const TOKEN = /^[\w-]{43}$/;
const IV_BYTES = 12;
const NO_STORE = { "Cache-Control": "no-store" };
const encoder = new TextEncoder();

export function createUploadLinks(
  options: UploadLinkOptions & { maxBytes: number },
  context: {
    prefix: string;
    config: Omit<RedmineConfig, "auth">;
    timeoutMs: number;
    onError: ((error: Error) => void) | undefined;
  },
): UploadLinkIssuer {
  const {
    store = memoryUploadLinkStore(),
    maxBytes,
    ttlSeconds = DEFAULT_UPLOAD_LINK_SECONDS,
  } = options;
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    throw new TypeError(`uploadLinks.maxBytes must be a whole number of bytes, got ${maxBytes}`);
  }
  if (!Number.isSafeInteger(ttlSeconds) || ttlSeconds < 1 || ttlSeconds > MAX_UPLOAD_LINK_SECONDS) {
    throw new TypeError(
      `uploadLinks.ttlSeconds must be a whole number from 1 to ${MAX_UPLOAD_LINK_SECONDS}, got ${ttlSeconds}`,
    );
  }
  const { prefix, config, timeoutMs, onError } = context;
  const fetch = withUserAgent(config.fetch);
  /**
   * The links this issuer made that are not yet taken or expired, by store key, with a hash of the
   * Redmine credential they upload with. Counting on it rather than on the presented token keeps an
   * OAuth client from passing the cap by refreshing for new tokens.
   */
  const waiting = new Map<string, { owner: string; expiresAt: number }>();

  function claim(keys: ReadonlyArray<string>, owner: string, expiresAt: number) {
    const now = nowSeconds();
    let mine = 0;
    for (const [other, link] of waiting) {
      if (link.expiresAt <= now) {
        waiting.delete(other);
      } else if (link.owner === owner) {
        mine++;
      }
    }
    if (mine + keys.length > MAX_LINKS_PER_CREDENTIAL) {
      throw new Error(
        `this credential has ${mine} upload links waiting and may have ${MAX_LINKS_PER_CREDENTIAL}, so ${keys.length} more do not fit. Use them, or wait for them to expire.`,
      );
    }
    for (const key of keys) {
      waiting.set(key, { owner, expiresAt });
    }
  }

  async function create(
    credential: Credential,
    presented: string,
    files: ReadonlyArray<UploadLinkFile>,
  ) {
    const links = await Promise.all(
      files.map(async (file) => {
        const token = randomToken();
        return { file, token, key: await sha256(token) };
      }),
    );
    const owner = await sha256(JSON.stringify(credential));
    const caller = await sha256(presented);
    const expiresAt = nowSeconds() + ttlSeconds;
    claim(
      links.map((link) => link.key),
      owner,
      expiresAt,
    );
    try {
      await Promise.all(
        links.map(async ({ file, token, key }) => {
          const record: LinkRecord = { credential, caller, file, expiresAt };
          await store.put(key, await seal(token, record), ttlSeconds);
        }),
      );
    } catch (error) {
      for (const { key } of links) {
        waiting.delete(key);
      }
      throw error;
    }
    return links.map(({ file, token }) => ({
      filename: file.filename,
      url: prefix + token,
      expiresAt,
    }));
  }

  async function upload(request: Request, record: LinkRecord): Promise<Response> {
    if (Number(request.headers.get("content-length")) > maxBytes) {
      return tooLarge(maxBytes);
    }
    if (request.body === null) {
      return failure(400, "Send the file as the request body, as curl --data-binary @<path> does.");
    }
    let over = false;
    const body = capped(request.body, maxBytes, () => {
      over = true;
    });
    const rm = createRedmine({ ...config, auth: record.credential, fetch, timeoutMs });
    try {
      const ref = await rm.attachments.upload(
        { file: body, ...record.file },
        { signal: request.signal },
      );
      return Response.json(ref, { status: 201, headers: NO_STORE });
    } catch (error) {
      if (over) {
        return tooLarge(maxBytes);
      }
      if (RedmineError.is(error) && "status" in error.data && error.data.status < 500) {
        return failure(error.data.status, `Redmine refused the upload: ${error.message}`);
      }
      onError?.(forLog(error, redactor(record.credential)));
      return failure(502, "Redmine did not take the upload. Ask for a new link and try again.");
    }
  }

  return {
    maxBytes,
    forCaller: (credential, presented) => ({
      maxBytes,
      create: (files) => create(credential, presented, files),
    }),
    async serve(request, token) {
      if (request.method !== "POST") {
        return methodNotAllowed("POST");
      }
      let record: LinkRecord | undefined;
      try {
        if (TOKEN.test(token)) {
          const key = await sha256(token);
          const sealed = await store.take(key);
          waiting.delete(key);
          record = await open(token, sealed);
        }
      } catch (error) {
        onError?.(forLog(error, redactor()));
        return failure(503, "Upload links cannot be checked right now. Try again in a moment.");
      }
      if (record === undefined || record.expiresAt <= nowSeconds()) {
        return failure(404, "This upload link is unknown, used or expired. Ask for a new one.");
      }
      const presented = presentedCredential(request);
      if (presented !== undefined && (await sha256(presented)) !== record.caller) {
        return failure(
          403,
          "This upload link belongs to the credential that asked for it. Send no other credential with it.",
        );
      }
      return upload(request, record);
    },
  };
}

/** The upload links a handler with this publicUrl serves, or undefined when it serves none. */
export function servedUploadLinks(
  publicUrl: string | undefined,
  maxBytes: number = MAX_UPLOAD_BYTES,
): { maxBytes: number } | undefined {
  return hostsUploadLinks(publicUrl) ? { maxBytes } : undefined;
}

export const LOCALHOST: ReadonlySet<string> = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Links carry a credential's worth of access, so they go out over https, or stay on this machine. */
export function hostsUploadLinks(publicUrl: string | undefined): publicUrl is string {
  const url = publicUrl === undefined ? null : URL.parse(publicUrl);
  return url !== null && (url.protocol === "https:" || LOCALHOST.has(url.hostname));
}

/**
 * An upload link store in this process's memory that drops records as they expire. It is atomic
 * within one process. Several processes or Worker isolates each have their own, so they need a shared
 * store instead.
 */
export function memoryUploadLinkStore(): UploadLinkStore {
  const records = new Map<string, { record: string; until: number }>();
  const sweep = (at: number) => {
    for (const [key, entry] of records) {
      if (entry.until <= at) {
        records.delete(key);
      }
    }
  };
  return {
    async put(key, record, ttlSeconds) {
      const at = Date.now();
      if (records.size >= MAX_MEMORY_LINKS) {
        sweep(at);
      }
      if (records.size >= MAX_MEMORY_LINKS) {
        throw new Error(`${MAX_MEMORY_LINKS} upload links are waiting to be used`);
      }
      records.set(key, { record, until: at + ttlSeconds * 1000 });
    },
    async take(key) {
      const entry = records.get(key);
      records.delete(key);
      return entry !== undefined && entry.until > Date.now() ? entry.record : undefined;
    },
  };
}

function presentedCredential(request: Request): string | undefined {
  const apiKey = request.headers.get("x-redmine-api-key")?.trim();
  if (apiKey) {
    return apiKey;
  }
  const authorization = request.headers.get("authorization");
  return authorization === null
    ? undefined
    : (/^Bearer +(\S+)$/i.exec(authorization)?.[1] ?? authorization);
}

/**
 * Passes at most `maxBytes` on. The source is never cancelled: on Node that destroys the socket before
 * the answer is written.
 */
function capped(
  source: ReadableStream<Uint8Array>,
  maxBytes: number,
  onOver: () => void,
): ReadableStream<Uint8Array> {
  const reader = source.getReader();
  let received = 0;
  return new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        const chunk = await reader.read();
        if (chunk.done) {
          controller.close();
          return;
        }
        received += chunk.value.byteLength;
        if (received > maxBytes) {
          onOver();
          linger(reader);
          controller.error(new Error(`The body is over ${maxBytes} bytes`));
          return;
        }
        controller.enqueue(chunk.value);
      },
      cancel: () => linger(reader),
    },
    { highWaterMark: 0 },
  );
}

async function keyOf(token: string): Promise<CryptoKey> {
  const bytes = fromBase64url(token);
  if (bytes === undefined) {
    throw new TypeError("An upload link token is not base64url");
  }
  return crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]);
}

async function seal(token: string, record: LinkRecord): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await keyOf(token),
    encoder.encode(JSON.stringify(record)),
  );
  const joined = new Uint8Array(IV_BYTES + sealed.byteLength);
  joined.set(iv);
  joined.set(new Uint8Array(sealed), IV_BYTES);
  return base64url(joined);
}

async function open(token: string, sealed: string | undefined): Promise<LinkRecord | undefined> {
  const bytes = sealed === undefined ? undefined : fromBase64url(sealed);
  if (bytes === undefined) {
    return undefined;
  }
  try {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: bytes.subarray(0, IV_BYTES) },
      await keyOf(token),
      bytes.subarray(IV_BYTES),
    );
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- AES-GCM authenticated it, so this server wrote the record
    return JSON.parse(new TextDecoder().decode(plain)) as LinkRecord;
  } catch {
    return undefined;
  }
}

function tooLarge(maxBytes: number): Response {
  return failure(413, `The file is over this link's limit of ${maxBytes} bytes.`);
}

function failure(status: number, error: string): Response {
  return Response.json({ error }, { status, headers: NO_STORE });
}
