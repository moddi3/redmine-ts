import { VERSIONS } from "../generated/versions.ts";
import type { BaseUrl, RetryPolicy } from "./config.ts";
import { RedmineError } from "./errors.ts";
import type { RedmineErrorData } from "./errors.ts";
import { checkScope, compileWhere, longForm } from "./listing.ts";
import { parseJson } from "./json.ts";
import type { JsonValue } from "./json.ts";
import type { Compiled, Page } from "./listing.ts";
import type { Op, QueryStyle } from "./op.ts";
import { normalizeResponse } from "./quirks.ts";
import { invalidInput, isRecord, unsendable } from "./util.ts";
import type { RawRecord } from "./raw.ts";

export interface Plan {
  readonly method: string;
  readonly url: URL;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: RequestInit["body"];
  readonly replayable: boolean;
  readonly lockVersion: boolean;
}

export function planRequest(
  base: BaseUrl,
  op: Op,
  input: Readonly<RawRecord>,
  extra: { as?: string; query?: Readonly<Record<string, string>> },
): Plan {
  const url = new URL(fillPath(op, input), base);
  if (!withinBase(url, base)) {
    throw invalidInput(`path "${op.path}" resolves outside baseUrl`, op.id);
  }

  const params = url.searchParams;
  for (const [key, style] of Object.entries(op.query)) {
    appendQuery(params, op, key, style, input[key]);
  }
  let filters: Record<string, Compiled> = {};
  const where = filtersIn(op, input);
  if (where !== undefined) {
    filters = compileWhere(op, where);
  }
  checkScope(op, filters, params);
  const query = extra.query ?? {};
  const long = longForm(op, filters, query);
  if (long === undefined) {
    for (const [key, { wire }] of Object.entries(filters)) {
      params.set(key, wire);
    }
    for (const [key, value] of Object.entries(query)) {
      params.set(key, value);
    }
  } else {
    for (const [key, value] of long) {
      params.append(key, value);
    }
  }

  const headers = {
    Accept: op.response.kind === "binary" ? "*/*" : "application/json",
    ...(extra.as === undefined ? {} : { "X-Redmine-Switch-User": extra.as }),
  };

  const owned = new Set([...op.pathParams, ...Object.keys(op.query), "where"]);
  const { body } = op;
  if (body === null) {
    rejectLeftovers(op, input, owned);
    return {
      method: op.method,
      url,
      headers,
      body: undefined,
      replayable: true,
      lockVersion: false,
    };
  }
  if (body.kind === "binary") {
    owned.add(body.key);
    rejectLeftovers(op, input, owned);
    const source = toBodyInit(input[body.key]);
    if (source === undefined) {
      throw invalidInput(
        `\`${body.key}\` must be a Blob, Uint8Array, ArrayBuffer or ReadableStream`,
        op.id,
      );
    }
    return {
      method: op.method,
      url,
      headers: { ...headers, "Content-Type": "application/octet-stream" },
      body: source,
      replayable: !(source instanceof ReadableStream),
      lockVersion: false,
    };
  }
  if (body.kind === "value") {
    owned.add(body.key);
    rejectLeftovers(op, input, owned);
    const value = input[body.key];
    return {
      method: op.method,
      url,
      headers: { ...headers, "Content-Type": "application/json" },
      body: jsonText(op, value),
      replayable: true,
      lockVersion: carriesLockVersion(value),
    };
  }

  const fields: RawRecord = {};
  const siblings: RawRecord = {};
  for (const [key, value] of Object.entries(input)) {
    if (owned.has(key)) {
      continue;
    }
    const sent = value === null && body.clear?.includes(key) ? "" : value;
    (body.siblings.includes(key) ? siblings : fields)[key] = sent;
  }
  const payload =
    body.envelope === null ? { ...fields, ...siblings } : { [body.envelope]: fields, ...siblings };
  return {
    method: op.method,
    url,
    headers: { ...headers, "Content-Type": "application/json" },
    body: jsonText(op, payload),
    replayable: true,
    lockVersion: carriesLockVersion(payload),
  };
}

function filtersIn(op: Op, input: Readonly<RawRecord>): Readonly<RawRecord> | undefined {
  const { where } = input;
  if (Object.hasOwn(op.query, "where") || where === undefined) {
    return undefined;
  }
  if (!isRecord(where)) {
    throw invalidInput("`where` must be an object", op.id);
  }
  return where;
}

function hasLockVersion(value: unknown): boolean {
  return isRecord(value) && value.lock_version !== undefined;
}

function carriesLockVersion(payload: unknown): boolean {
  return (
    hasLockVersion(payload) || (isRecord(payload) && Object.values(payload).some(hasLockVersion))
  );
}

export interface Deletion {
  readonly effect: string;
  readonly unless?: Unless;
}

interface Unless {
  readonly read: Op;
  readonly keeps: (record: unknown) => boolean;
}

const ATTACHMENTS = "`deleted_attachment_ids` deletes those attachments";

const deletesAttachments = ({ deleted_attachment_ids: ids }: Readonly<RawRecord>) =>
  ids !== undefined && ids !== null && !(Array.isArray(ids) && ids.length === 0);

const DELETING_UPDATES: ReadonlyArray<{
  route: RegExp;
  envelope: string;
  deletes: (fields: Readonly<RawRecord>, route: string) => boolean | Unless;
  effect: string;
}> = [
  {
    route: /^journals\/[^/]+$/,
    envelope: "journal",
    deletes: ({ notes }) => notes === null || (typeof notes === "string" && notes.trim() === ""),
    effect:
      "blank `notes` delete the journal on Redmine 6.1.0 to 6.1.3 and 7.0.0, and hide it from include=journals on later versions",
  },
  {
    route: /^memberships\/[^/]+$/,
    envelope: "membership",
    // MembersController#update reads a missing role_ids as none.
    deletes: ({ role_ids }, route) =>
      !Array.isArray(role_ids) || role_ids.length === 0 || currentRoleCheck(route, role_ids),
    effect:
      "`role_ids` that name none of the membership's current roles can delete it. To swap roles, send the new roles with one current role, then send the new roles alone",
  },
  { route: /^issues\/[^/]+$/, envelope: "issue", deletes: deletesAttachments, effect: ATTACHMENTS },
  {
    route: /^projects\/[^/]+\/wiki\/[^/]+$/,
    envelope: "wiki_page",
    deletes: deletesAttachments,
    effect: ATTACHMENTS,
  },
];

/**
 * Redmine drops each named role the key cannot manage, which the API does not show, and keeps each current
 * role the key cannot manage. So a named role the membership has now stays either way, and the membership with it.
 */
function currentRoleCheck(route: string, roleIds: ReadonlyArray<unknown>): Unless {
  // Redmine reads ids with Ruby's to_i, which takes "3x" as 3, so only ids that read the same here count.
  const named = new Set(
    roleIds.flatMap((id) =>
      typeof id === "number"
        ? [id]
        : typeof id === "string" && /^\d+$/.test(id)
          ? [Number(id)]
          : [],
    ),
  );
  return {
    read: {
      id: "getMembership",
      method: "GET",
      path: `${route.replace(/\..*$/, "")}.json`,
      pathParams: [],
      query: {},
      filters: {},
      customFieldFilters: false,
      body: null,
      response: { kind: "item", unwrap: "membership" },
      includes: [],
      since: VERSIONS[0],
      until: null,
      safety: "read",
      stability: "stable",
    },
    keeps: (membership) =>
      isRecord(membership) &&
      Array.isArray(membership.roles) &&
      membership.roles.some(
        (role) => isRecord(role) && typeof role.id === "number" && named.has(role.id),
      ),
  };
}

// Rails reads these `_destroy` values as false, and a blank one as nil. Any other value destroys the record.
const KEEPS_RECORD = new Set<unknown>([
  null,
  "",
  false,
  0,
  "0",
  "f",
  "F",
  "false",
  "FALSE",
  "off",
  "OFF",
]);

function destroyingField(value: unknown, field?: string): string | undefined {
  const children = Array.isArray(value)
    ? value.map((item) => [undefined, item] as const)
    : isRecord(value)
      ? Object.entries(value)
      : [];
  for (const [key, child] of children) {
    if (field !== undefined && key === "_destroy" && !KEEPS_RECORD.has(child)) {
      return field;
    }
    const found = destroyingField(child, key?.endsWith("_attributes") ? key : field);
    if (found !== undefined) {
      return found;
    }
  }
  return undefined;
}

function destroyingQueryField(query: string): string | undefined {
  // Rack 2 also splits a query on `;`.
  for (const [key, value] of new URLSearchParams(query.replaceAll(";", "&"))) {
    const names: ReadonlyArray<string> = key.match(/[^[\]]+/g) ?? [];
    const at = names.findLastIndex((name) => name.endsWith("_attributes"));
    const keeps = key.endsWith("[_destroy]") && KEEPS_RECORD.has(value);
    if (at !== -1 && names.includes("_destroy", at + 1) && !keeps) {
      return names[at];
    }
  }
  return undefined;
}

export function deletedBy(base: BaseUrl, plan: Plan): Deletion | undefined {
  if (plan.method === "GET") {
    return undefined;
  }
  const body: unknown = typeof plan.body === "string" ? JSON.parse(plan.body) : undefined;
  // Rails nested attributes destroy a record on any route, plugin routes included.
  const nested = destroyingField(body) ?? destroyingQueryField(plan.url.search);
  if (nested !== undefined) {
    return { effect: `\`_destroy\` in \`${nested}\` deletes that record` };
  }
  if (plan.method !== "PUT" && plan.method !== "PATCH") {
    return undefined;
  }
  // Rails squeezes repeated slashes and drops a trailing one before routing.
  const route = plan.url.pathname
    .slice(base.pathname.length)
    .replaceAll(/\/+/g, "/")
    .replaceAll(/^\/|\/$/g, "");
  const rule = DELETING_UPDATES.find((candidate) => candidate.route.test(route));
  if (rule === undefined) {
    return undefined;
  }
  const { effect } = rule;
  // Rails merges query parameters over the body's, so an envelope field there replaces the body's envelope.
  if ([...plan.url.searchParams.keys()].some((key) => key.startsWith(`${rule.envelope}[`))) {
    return { effect };
  }
  const fields = isRecord(body) ? body[rule.envelope] : undefined;
  const deletes = isRecord(fields) && rule.deletes(fields, route);
  if (deletes === false) {
    return undefined;
  }
  return deletes === true ? { effect } : { effect, unless: deletes };
}

/** JSON.stringify would silently drop a function or a symbol, and write an undefined array item as null. */
function jsonText(op: Op, value: unknown): string {
  let text: string | undefined;
  try {
    text = JSON.stringify(value, function (this: unknown, _key, v: unknown) {
      if (v === undefined && Array.isArray(this)) {
        throw new TypeError("undefined in an array cannot be sent as JSON");
      }
      const kind = typeof v;
      if (kind === "function" || kind === "symbol" || kind === "bigint") {
        throw new TypeError(`a ${kind} cannot be sent as JSON`);
      }
      const refused = unsendable(v instanceof Number ? v.valueOf() : v);
      if (refused !== undefined) {
        throw new TypeError(refused);
      }
      return v;
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "it cannot be serialized";
    throw invalidInput(`request body is not JSON: ${reason}`, op.id);
  }
  if (text === undefined) {
    throw invalidInput("request body must be a JSON value", op.id);
  }
  return text;
}

function fillPath(op: Op, input: Readonly<RawRecord>): string {
  let path = op.path;
  for (const key of op.pathParams) {
    const value = input[key];
    if (typeof value !== "string" && typeof value !== "number") {
      throw invalidInput(`path parameter \`${key}\` is required (string or number)`, op.id);
    }
    const refused = unsendable(value);
    if (refused !== undefined) {
      throw invalidInput(`path parameter \`${key}\`: ${refused}`, op.id);
    }
    const text = String(value);
    if (text === "" || text === "." || text === "..") {
      throw invalidInput(`path parameter \`${key}\` is not a valid path segment`, op.id);
    }
    if (text.includes("\n")) {
      throw invalidInput(
        `path parameter \`${key}\`: a line feed cannot be sent, because Redmine reads a project or repository id from one line of the value; remove the line feed`,
        op.id,
      );
    }
    path = path.replace(`{${key}}`, () => encodeURIComponent(text));
  }
  return path;
}

function appendQuery(
  params: URLSearchParams,
  op: Op,
  key: string,
  style: QueryStyle,
  value: unknown,
): void {
  if (value === undefined || value === null) {
    return;
  }
  const values = (Array.isArray(value) ? value : [value]).map((v) => queryText(op, key, v));
  if (Array.isArray(value) && values.length === 0) {
    return;
  }
  switch (style) {
    case "brackets":
      for (const v of values) {
        params.append(`${key}[]`, v);
      }
      break;
    case "repeat":
      for (const v of values) {
        params.append(key, v);
      }
      break;
    case "scalar":
    case "csv":
      params.set(key, values.join(","));
      break;
    default: {
      const exhaustive: never = style;
      return exhaustive;
    }
  }
}

function queryText(op: Op, key: string, value: unknown): string {
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    const refused = unsendable(value);
    if (refused !== undefined) {
      throw invalidInput(`query parameter \`${key}\`: ${refused}`, op.id);
    }
    return String(value);
  }
  throw invalidInput(`query parameter \`${key}\` takes strings, numbers or booleans`, op.id);
}

function rejectLeftovers(op: Op, input: Readonly<RawRecord>, owned: ReadonlySet<string>): void {
  const leftover = Object.keys(input).filter((k) => !owned.has(k) && input[k] !== undefined);
  if (leftover.length > 0) {
    throw invalidInput(
      `${op.id} takes no ${leftover.map((k) => `\`${k}\``).join(", ")}; Redmine would silently ignore it`,
      op.id,
    );
  }
}

function toBodyInit(value: unknown): RequestInit["body"] {
  if (value instanceof Blob || value instanceof ArrayBuffer || value instanceof ReadableStream) {
    return value;
  }
  if (value instanceof Uint8Array) {
    return value.buffer instanceof ArrayBuffer
      ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
      : value.slice();
  }
  return undefined;
}

export type Outcome =
  | { type: "ok"; value: JsonValue | undefined }
  | { type: "follow"; url: URL; bare: boolean }
  | { type: "fail"; error: RedmineError };

const MAX_REDIRECTS = 5;

const REDIRECTS = new Set([301, 302, 303, 307, 308]);

const BODY_LIMIT = 2048;

export function interpret(
  op: Op,
  response: {
    status: number;
    type: ResponseType;
    contentType: string | null;
    text: string;
    location: string | null;
    url: URL;
    base: BaseUrl;
    hops: number;
    bare: boolean;
    requestId: string | null;
    switchUser: string | undefined;
    lockVersion: boolean;
  },
): Outcome {
  const { status, contentType, text } = response;
  const context = {
    op: op.id,
    ...(response.requestId === null ? {} : { request_id: response.requestId }),
  };
  const fail = (data: RedmineErrorData): Outcome => ({
    type: "fail",
    error: new RedmineError(data, context),
  });

  if (status >= 200 && status < 300) {
    const root = op.method === "GET" && op.response.kind === "item" ? op.response.unwrap : null;
    const missingRecord = (): Outcome =>
      fail({
        kind: "protocol",
        reason: "missing_record",
        hint: `expected an object under "${root}"`,
        status,
        body: truncate(text),
      });
    if (text.trim() === "") {
      return root === null ? { type: "ok", value: undefined } : missingRecord();
    }
    if (contentType !== null && !/json/i.test(contentType)) {
      return fail({
        kind: "protocol",
        reason: "non_json",
        hint: `expected JSON but got "${contentType}"; baseUrl may point at a login page or the wrong subpath (e.g. a missing "/redmine"), or the REST API is disabled`,
      });
    }
    let value: JsonValue;
    try {
      value = parseJson(text);
    } catch {
      return fail({
        kind: "protocol",
        reason: "bad_json",
        hint: "the response body is not valid JSON",
      });
    }
    if (root !== null && !(isRecord(value) && isRecord(value[root]))) {
      return missingRecord();
    }
    return { type: "ok", value };
  }

  if (response.type === "opaqueredirect") {
    return fail({
      kind: "moved",
      status,
      hint: "The browser hides where the server redirects, so the client follows no redirect. Check the server's real address.",
    });
  }
  const location =
    REDIRECTS.has(status) && response.location ? parseUrl(response.location, response.url) : null;
  if (location !== null) {
    const hop = redirect(op, response.url, location, response);
    return "url" in hop
      ? { type: "follow", ...hop }
      : fail({ kind: "moved", status, location: location.href, ...hop });
  }
  // A hop outside Redmine answers for the storage it reached, so its status says nothing about Redmine's credentials.
  if (response.bare) {
    return fail({ kind: "http", status, body: truncate(text) });
  }

  switch (status) {
    case 401:
      return fail({ kind: "unauthorized", status });
    case 403:
      return fail({ kind: "forbidden", status });
    case 404:
      return fail({ kind: "not_found", status });
    case 406:
      return fail({ kind: "not_acceptable", status });
    case 409:
      return fail({ kind: "conflict", status });
    case 412:
      if (response.switchUser === undefined) {
        break;
      }
      return fail({
        kind: "switch_user_rejected",
        reason: "rejected_by_server",
        status,
        login: response.switchUser,
      });
    case 422: {
      const messages = validationMessages(text);
      if (messages?.length === 0 && response.lockVersion) {
        return fail({ kind: "conflict", status });
      }
      if (messages !== undefined) {
        return fail({ kind: "validation", status, messages });
      }
      break;
    }
  }
  return fail({ kind: "http", status, body: truncate(text) });
}

const WIKI_PAGE_PATH = /^projects\/([^/]+)\/wiki\/([^/]+)(?:\/\d+)?$/;
const TITLEIZE_REMOVES = /[ \t\n\v\f\r,./?;|:]/;

/** Redmine answers 401 to a valid key on a path that does not end in a lower-case .json or .xml. */
export function isApiPath(url: string): boolean {
  return /\.(?:json|xml)$/.test(new URL(url, "http://redmine.invalid/").pathname);
}

export function withinBase(url: URL, base: BaseUrl): boolean {
  return url.origin === base.origin && url.pathname.startsWith(base.pathname);
}

function redirect(
  op: Op,
  from: URL,
  to: URL,
  { base, hops, bare }: { base: BaseUrl; hops: number; bare: boolean },
):
  | { url: URL; bare: boolean }
  | { page: { project_id: string; wiki_page_title: string } }
  | { hint: string; base_url?: string } {
  // fetch refuses to send a request to such a URL.
  if (to.username !== "" || to.password !== "") {
    return { hint: "The client follows no redirect to an address with a user name or password." };
  }
  if (withinBase(to, base) && ENCODED_SEPARATOR.test(to.pathname.slice(base.pathname.length))) {
    return {
      hint: "The client follows no redirect whose path holds an encoded slash or backslash, which a proxy may route outside baseUrl.",
    };
  }
  const page = wikiPage(to, base);
  if (page !== undefined) {
    return { page };
  }
  if (hops >= MAX_REDIRECTS) {
    return { hint: `The client follows at most ${MAX_REDIRECTS} redirects.` };
  }
  const address = bare ? undefined : serverAddress(from, to, base);
  const suggest = address === undefined ? {} : { base_url: address };
  if (op.method !== "GET") {
    return { hint: `The client follows no redirect for a ${op.method}.`, ...suggest };
  }
  if (!bare && withinBase(to, base)) {
    return { url: to, bare: false };
  }
  if (base.protocol === "http:" && to.protocol === "https:" && to.hostname === base.hostname) {
    return {
      hint: "The client does not follow http to https, and this request already sent its credentials over http in clear text.",
      base_url: address ?? `https://${to.host}${base.pathname}`,
    };
  }
  if (op.response.kind === "binary") {
    return to.protocol === "https:"
      ? { url: to, bare: true }
      : { hint: "A download follows a redirect outside baseUrl only to https." };
  }
  return { hint: "The client follows a redirect only within baseUrl.", ...suggest };
}

const ENCODED_SEPARATOR = /%2f|%5c/i;

/** The base `to` would have when it names the same API path as `from` under another address. */
function serverAddress(from: URL, to: URL, base: BaseUrl): string | undefined {
  const path = from.pathname.slice(base.pathname.length);
  const downgrade = base.protocol === "https:" && to.protocol === "http:";
  if (downgrade || path === "" || !to.pathname.endsWith(`/${path}`)) {
    return undefined;
  }
  const address = `${to.origin}${to.pathname.slice(0, -path.length)}`;
  return address === base.href ? undefined : address;
}

function parseUrl(url: string, base: URL): URL | null {
  try {
    return new URL(url, base);
  } catch {
    return null;
  }
}

function wikiPage(
  url: URL,
  base: BaseUrl,
): { project_id: string; wiki_page_title: string } | undefined {
  if (!withinBase(url, base)) {
    return undefined;
  }
  const [, project, title] = WIKI_PAGE_PATH.exec(url.pathname.slice(base.pathname.length)) ?? [];
  if (project === undefined || title === undefined) {
    return undefined;
  }
  try {
    const wiki_page_title = decodeURIComponent(title);
    return TITLEIZE_REMOVES.test(wiki_page_title)
      ? undefined
      : { project_id: decodeURIComponent(project), wiki_page_title };
  } catch {
    return undefined;
  }
}

function validationMessages(text: string): ReadonlyArray<string> | undefined {
  try {
    const parsed: unknown = JSON.parse(text);
    if (!isRecord(parsed) || !Array.isArray(parsed.errors)) {
      return undefined;
    }
    const errors: Array<unknown> = parsed.errors;
    return errors.every((e) => typeof e === "string") ? errors : undefined;
  } catch {
    return undefined;
  }
}

function truncate(text: string): string {
  if (text.length <= BODY_LIMIT) {
    return text;
  }
  const bytes = new TextEncoder().encode(text);
  return bytes.length <= BODY_LIMIT
    ? text
    : new TextDecoder().decode(bytes.subarray(0, BODY_LIMIT));
}

export function retryDecision(
  op: Op,
  error: RedmineError,
  retriesMade: number,
  policy: RetryPolicy,
  replayable: boolean,
  retryAfterMs: number | undefined,
): { retry: false } | { retry: true; delayMs: number } {
  if (!replayable || retriesMade >= policy.attempts || !isRetryable(op, error)) {
    return { retry: false };
  }
  const jitter = Math.random() * policy.baseMs * 2 ** retriesMade;
  return { retry: true, delayMs: Math.min(policy.maxMs, retryAfterMs ?? jitter) };
}

function isRetryable(op: Op, error: RedmineError): boolean {
  const { data } = error;
  if (data.kind === "http" && data.status === 429) {
    return true;
  }
  const transient =
    data.kind === "network" ||
    data.kind === "timeout" ||
    (data.kind === "http" && (data.status === 502 || data.status === 503 || data.status === 504));
  return transient && op.safety !== "write";
}

export function decode(
  op: Op,
  value: JsonValue | undefined,
  normalize: boolean,
): JsonValue | Page<JsonValue> | undefined {
  const { response } = op;
  switch (response.kind) {
    case "item": {
      const wire = normalize && value !== undefined ? normalizeResponse(value) : value;
      return response.unwrap !== null && isRecord(wire) ? wire[response.unwrap] : wire;
    }
    case "list":
      return decodePage(op, value, normalize);
    case "empty":
    case "binary":
      return undefined;
    default: {
      const exhaustive: never = response;
      return exhaustive;
    }
  }
}

export function decodePage(
  op: Op,
  value: JsonValue | undefined,
  normalize: boolean,
): Page<JsonValue> {
  const { response } = op;
  if (response.kind !== "list") {
    throw invalidInput(`${op.id} is not a list operation`, op.id);
  }
  const wire = normalize && value !== undefined ? normalizeResponse(value) : value;
  const items = isRecord(wire) ? wire[response.items] : undefined;
  if (!Array.isArray(items) || !isRecord(wire)) {
    throw new RedmineError(
      { kind: "protocol", reason: "bad_json", hint: `expected an array under "${response.items}"` },
      { op: op.id },
    );
  }
  const count = (key: string, fallback: number): number =>
    typeof wire[key] === "number" ? wire[key] : fallback;
  return {
    items,
    total_count: response.paged ? count("total_count", items.length) : undefined,
    offset: count("offset", 0),
    limit: count("limit", items.length),
  };
}
