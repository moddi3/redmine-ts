import { RedmineError } from "@redmine-ts/sdk";
import type { Auth, RedmineErrorData } from "@redmine-ts/sdk";
import type { JsonObject } from "./json.ts";

export const HIDDEN = "[hidden by @redmine-ts/toolkit]";

const SHORTEST_CREDENTIAL_TO_HIDE = 20;

/** A source that mints a token per request would grow the list without end, and `redact` reads every entry. */
const TOKENS_KEPT = 16;

export interface Redact {
  (text: string): string;
  (error: RedmineError): ReturnType<RedmineError["toJSON"]>;
  <D extends RedmineErrorData>(data: D): D;
  (record: JsonObject): JsonObject;
  (value: unknown): unknown;
}

export function revealKeys(text: string): string;
export function revealKeys(error: RedmineError): ReturnType<RedmineError["toJSON"]>;
export function revealKeys<D extends RedmineErrorData>(data: D): D;
export function revealKeys(record: JsonObject): JsonObject;
export function revealKeys(value: unknown): unknown;
export function revealKeys(value: unknown): unknown {
  return RedmineError.is(value) ? value.toJSON() : value;
}

export function redactor(...auths: ReadonlyArray<Auth | undefined>): Redact {
  return redactorOf(credentialsOf(auths));
}

/** The string credentials of `auths` that `redact` hides, longest first. */
function credentialsOf(auths: ReadonlyArray<Auth | undefined>): ReadonlyArray<string> {
  return auths
    .flatMap((auth) => {
      const sent =
        auth && ("apiKey" in auth ? auth.apiKey : "bearer" in auth ? auth.bearer : undefined);
      return typeof sent === "string" && sent.length >= SHORTEST_CREDENTIAL_TO_HIDE ? [sent] : [];
    })
    .toSorted((a, b) => b.length - a.length);
}

interface RedactingAuth {
  readonly auth: Auth | undefined;
  readonly redact: Redact;
  /** What `redact` hides, longest first. A bearer source adds each token as it returns it. */
  readonly credentials: ReadonlyArray<string>;
}

/**
 * Wraps a bearer source so that `redact` hides each token from the moment the source returns it.
 * Tools built for another source never see these tokens, so only this `redact` hides them.
 */
export function redactingAuth(auth: Auth | undefined): RedactingAuth {
  if (auth === undefined || !("bearer" in auth) || typeof auth.bearer === "string") {
    const credentials = credentialsOf([auth]);
    return { auth, redact: redactorOf(credentials), credentials };
  }
  const source = auth.bearer;
  const recent: Array<string> = [];
  const credentials: Array<string> = [];
  const learn = (token: string): string => {
    if (token.length >= SHORTEST_CREDENTIAL_TO_HIDE && !recent.includes(token)) {
      recent.push(token);
      recent.splice(0, recent.length - TOKENS_KEPT);
      credentials.splice(0, credentials.length, ...recent.toSorted((a, b) => b.length - a.length));
    }
    return token;
  };
  const refresh = source.refresh?.bind(source);
  return {
    auth: {
      bearer: {
        token: async () => learn(await source.token()),
        refresh: refresh && (async () => learn(await refresh())),
      },
    },
    redact: redactorOf(credentials),
    credentials,
  };
}

/** Takes `credentials` longest first, and reads them on every call so that a token learned later is hidden too. */
function redactorOf(credentials: ReadonlyArray<string>): Redact {
  function redact(text: string): string;
  function redact(error: RedmineError): ReturnType<RedmineError["toJSON"]>;
  function redact<D extends RedmineErrorData>(data: D): D;
  function redact(record: JsonObject): JsonObject;
  function redact(value: unknown): unknown;
  function redact(value: unknown): unknown {
    if (typeof value === "string") {
      return hideCredentials(value, credentials);
    }
    if (RedmineError.is(value)) {
      return redact(value.toJSON());
    }
    if (Array.isArray(value)) {
      return value.map(redact);
    }
    if (typeof value !== "object" || value === null) {
      return value;
    }
    return Object.fromEntries(
      Object.entries(value).map(([key, field]) => [
        key,
        key === "api_key"
          ? HIDDEN
          : // An error's `body` holds a response that may have skipped `hidingKeys`, cut and so maybe not JSON.
            key === "body" && typeof field === "string"
            ? hideKeyFields(redact(field))
            : redact(field),
      ]),
    );
  }
  return redact;
}

function hideCredentials(text: string, credentials: ReadonlyArray<string>): string {
  return credentials.reduce((hidden, credential) => hidden.replaceAll(credential, HIDDEN), text);
}

export interface HiddenKeys {
  /** `redact(text)`. */
  readonly text: string;
  /** In order, what each placeholder in `text` stands for. */
  readonly hidden: ReadonlyArray<string>;
}

/**
 * `text` with `credentials`, longest first, hidden as `redact` hides them, and in order what each placeholder in
 * it stands for: a credential, or the placeholder itself where `text` already held it. Undefined when hiding one
 * credential forms another in the text, so that the placeholders cannot be told apart.
 */
export function hideKeys(text: string, credentials: ReadonlyArray<string>): HiddenKeys | undefined {
  // A piece with `hidden` is a placeholder; only the others are searched for the next secret.
  let pieces: Array<{ text: string; hidden?: string }> = [{ text }];
  for (const secret of [...credentials, HIDDEN]) {
    pieces = pieces.flatMap((piece) => {
      if (piece.hidden !== undefined) {
        return [piece];
      }
      const [first = "", ...rest] = piece.text.split(secret);
      return [
        { text: first },
        ...rest.flatMap((part) => [{ text: HIDDEN, hidden: secret }, { text: part }]),
      ];
    });
  }
  const shown = pieces.map((piece) => piece.text).join("");
  return shown === hideCredentials(text, credentials)
    ? { text: shown, hidden: pieces.flatMap((piece) => piece.hidden ?? []) }
    : undefined;
}

const MAX_ERROR_DEPTH = 4;
const MAX_FIELD_DEPTH = 4;
const MAX_ENTRIES = 50;
const MAX_VALUES = 1000;
const UNCOPYABLE = "The server could not copy this error for the log";

type Logged = string | number | boolean | null | undefined | Error | LoggedObject | Array<Logged>;

interface LoggedObject {
  [key: string]: Logged;
}

interface Copying {
  readonly redact: Redact;
  readonly copies: Map<object, Logged>;
  values: number;
}

interface Depth {
  readonly errors: number;
  readonly fields: number;
}

export function forLog(error: unknown, redact: Redact): Error {
  const copying: Copying = { redact, copies: new Map(), values: 0 };
  try {
    return isError(error) ? copyError(error, copying, 0) : new Error(text(error, copying));
  } catch {
    return fallback(error, copying);
  }
}

function fallback(error: unknown, copying: Copying): Error {
  try {
    if (!isError(error)) {
      return new Error(UNCOPYABLE);
    }
    const copy = new Error(text(error.message, copying));
    define(copy, "name", text(error.constructor.name, copying), false);
    return copy;
  } catch {
    return new Error(UNCOPYABLE);
  }
}

function isError(value: unknown): value is Error {
  return value instanceof Error || Object.prototype.toString.call(value) === "[object Error]";
}

function text(value: unknown, copying: Copying): string {
  const scalar = typeof value === "object" && value !== null ? scalarOf(value) : undefined;
  return copying.redact(String(scalar ?? value));
}

function copyError(error: Error, copying: Copying, errors: number): Error {
  const depth = { errors, fields: 0 };
  const message = text(error.message, copying);
  const name = text(error.name, copying);
  const redmine = RedmineError.is(error);
  const data = redmine ? logged(error.data, copying, depth) : undefined;
  const inner = innerErrors(error);
  const copy =
    (redmine ? rebuilt(data) : undefined) ??
    (inner === undefined ? new Error(message) : new AggregateError([], message));
  copying.copies.set(error, copy);
  const setHere = new Set([...NOT_COPIED, "message", "name", "stack", "cause"]);
  define(copy, "message", message, false);
  if (copy.name !== name) {
    define(copy, "name", name, false);
  }
  if (redmine) {
    setHere.add("data");
    define(copy, "data", data, true);
  }
  if ("cause" in error) {
    define(copy, "cause", logged(error.cause, copying, depth), false);
  }
  if (inner !== undefined) {
    setHere.add("errors");
    define(copy, "errors", logged(inner, copying, depth), false);
  }
  const keys = Object.keys(error).filter((key) => !setHere.has(key));
  fill(copy, error, keys, keys.length, copying, depth);
  define(copy, "stack", stackOf(error.stack, `${name}: ${message}`, copying), false);
  return copy;
}

function stackOf(original: unknown, header: string, copying: Copying): string {
  if (typeof original !== "string") {
    return original === undefined ? header : text(original, copying);
  }
  const stack = copying.redact(original);
  const frames = stack.indexOf("\n    at ");
  if (frames !== -1) {
    return `${header}${stack.slice(frames)}`;
  }
  return stack.includes("\n") ? stack : header;
}

function innerErrors(error: Error): Array<unknown> | undefined {
  const field = Object.getOwnPropertyDescriptor(error, "errors");
  const errors: unknown = field?.value;
  return field?.enumerable === false && Array.isArray(errors) ? errors : undefined;
}

function rebuilt(data: Logged): RedmineError | undefined {
  if (!isErrorData(data)) {
    return undefined;
  }
  try {
    return new RedmineError(data);
  } catch {
    return undefined;
  }
}

function isErrorData(value: Logged): value is Logged & RedmineErrorData {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    !(value instanceof Error) &&
    "kind" in value &&
    typeof value.kind === "string"
  );
}

function logged(value: unknown, copying: Copying, depth: Depth): Logged {
  switch (typeof value) {
    case "string":
      return copying.redact(value);
    case "number":
    case "boolean":
    case "undefined":
      return value;
    case "bigint":
      return String(value);
    case "symbol":
      return "[symbol]";
    case "function":
      return "[function]";
    case "object":
      break;
  }
  if (value === null) {
    return null;
  }
  const scalar = scalarOf(value);
  if (scalar !== undefined) {
    return logged(scalar, copying, depth);
  }
  if (copying.copies.has(value)) {
    return copying.copies.get(value);
  }
  if (++copying.values > MAX_VALUES) {
    return `[left out: more than ${MAX_VALUES} objects]`;
  }
  if (isError(value)) {
    return depth.errors < MAX_ERROR_DEPTH
      ? copyError(value, copying, depth.errors + 1)
      : `[left out: errors nested more than ${MAX_ERROR_DEPTH} deep]`;
  }
  if (depth.fields >= MAX_FIELD_DEPTH) {
    return `[left out: fields nested more than ${MAX_FIELD_DEPTH} deep]`;
  }
  const inner = { errors: depth.errors, fields: depth.fields + 1 };
  if (Array.isArray(value)) {
    const copy: Array<Logged> = [];
    copying.copies.set(value, copy);
    const length = Math.min(value.length, MAX_ENTRIES);
    const keys = Array.from({ length }, (_, index) => String(index));
    fill(copy, value, keys, value.length, copying, inner);
    return copy;
  }
  const copy: LoggedObject = {};
  copying.copies.set(value, copy);
  const keys = Object.keys(value).filter((key) => !NOT_COPIED.has(key));
  fill(copy, value, keys, keys.length, copying, inner);
  return copy;
}

const NOT_COPIED: ReadonlySet<string> = new Set(["toString", "valueOf", "constructor"]);

type Scalar = string | number | boolean | bigint;

const BOXED = new Set([
  "[object String]",
  "[object Number]",
  "[object Boolean]",
  "[object BigInt]",
]);

const UNBOXERS: ReadonlyArray<(value: unknown) => Scalar> = [
  (value) => String.prototype.valueOf.call(value),
  (value) => Number.prototype.valueOf.call(value),
  (value) => Boolean.prototype.valueOf.call(value),
  (value) => BigInt.prototype.valueOf.call(value),
];

const BINARY = new Set(["[object ArrayBuffer]", "[object SharedArrayBuffer]"]);

const TYPED_ARRAY_PROTOTYPE = Reflect.getPrototypeOf(Uint8Array.prototype);

function scalarOf(value: unknown): Scalar | undefined {
  const tag = Object.prototype.toString.call(value);
  if (isBinary(value, tag)) {
    return binaryLabel(value);
  }
  const boxed =
    BOXED.has(tag) ||
    value instanceof String ||
    value instanceof Number ||
    value instanceof Boolean ||
    value instanceof BigInt;
  const indexed =
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.hasOwn(value, "0");
  if (!boxed && !indexed) {
    return undefined;
  }
  for (const unbox of UNBOXERS) {
    try {
      return unbox(value);
    } catch {
      continue;
    }
  }
  return boxed ? "[boxed value]" : undefined;
}

function isBinary(value: unknown, tag: string): value is ArrayBufferLike | ArrayBufferView {
  return (
    ArrayBuffer.isView(value) ||
    value instanceof ArrayBuffer ||
    value instanceof DataView ||
    (typeof value === "object" &&
      value !== null &&
      Object.prototype.isPrototypeOf.call(TYPED_ARRAY_PROTOTYPE, value)) ||
    BINARY.has(tag)
  );
}

function binaryLabel(value: ArrayBufferLike | ArrayBufferView): string {
  try {
    const bytes = Number(value.byteLength);
    return Number.isSafeInteger(bytes) ? `[binary data of ${bytes} bytes]` : "[binary data]";
  } catch {
    return "[binary data]";
  }
}

function fill(
  copy: Error | LoggedObject | Array<Logged>,
  source: unknown,
  keys: ReadonlyArray<string>,
  total: number,
  copying: Copying,
  depth: Depth,
): void {
  for (const key of keys.slice(0, MAX_ENTRIES)) {
    const field = Object.getOwnPropertyDescriptor(source, key);
    const value: unknown = field?.get ? field.get.call(source) : field?.value;
    define(
      copy,
      copying.redact(key),
      key === "api_key" ? HIDDEN : logged(value, copying, depth),
      true,
    );
  }
  if (total > MAX_ENTRIES) {
    const leftOut = `[left out: ${total - MAX_ENTRIES} more entries]`;
    define(copy, Array.isArray(copy) ? String(MAX_ENTRIES) : "[left out]", leftOut, true);
  }
}

function define(
  target: Error | LoggedObject | Array<Logged>,
  key: string,
  value: Logged,
  enumerable: boolean,
): void {
  Object.defineProperty(target, key, { value, enumerable, writable: true, configurable: true });
}

const API_KEY_IN_TEXT = /("api_key"\s*:\s*)"(?:[^"\\]|\\.)*"?/g;

/**
 * Reads each body as text, which changes the bytes of a file. With `errorsOnly`, a 2xx response passes as it
 * came, and only the others have their keys hidden, so a download keeps its bytes.
 */
export function hidingKeys(
  send: typeof fetch,
  redact: Redact,
  { errorsOnly = false }: { readonly errorsOnly?: boolean } = {},
): typeof fetch {
  return async (input, init) => {
    const response = await send(input, init);
    // A Response cannot be built with status 0, which a browser gives an opaque redirect.
    if (
      response.type === "opaqueredirect" ||
      response.status < 200 ||
      (response.ok && errorsOnly)
    ) {
      return response;
    }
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

function hide(text: string, redact: Redact): string {
  try {
    return JSON.stringify(redact(JSON.parse(text)));
  } catch {
    return hideKeyFields(redact(text));
  }
}

function hideKeyFields(text: string): string {
  return text.replaceAll(API_KEY_IN_TEXT, `$1"${HIDDEN}"`);
}
