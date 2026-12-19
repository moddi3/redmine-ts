import { resolveConfig } from "./core/config.ts";
import type { Access, AllowedMethods, CallOptions, RedmineConfig } from "./core/config.ts";
import { createEngine } from "./core/engine.ts";
import type { Engine } from "./core/engine.ts";
import { RedmineError } from "./core/errors.ts";
import { createAttachmentFiles, createUploadingCall } from "./core/files.ts";
import type { AttachmentFiles } from "./core/files.ts";
import { checkJournals, createJournalCheck, readProof } from "./core/journals.ts";
import type { JournalProof } from "./core/journals.ts";
import { uploadKey } from "./core/op.ts";
import type { Op, HttpMethod } from "./core/op.ts";
import { invalidInput, isRecord, own } from "./core/util.ts";
import { ops } from "./generated/ops.ts";
import type { HttpMethods, Resources } from "./generated/resources.ts";
import { SLOTS } from "./generated/slots.ts";
import { VERSIONS } from "./generated/versions.ts";
import type { LatestVersion, RedmineVersion } from "./generated/versions.ts";
import type { RawRecord } from "./core/raw.ts";

export interface Extras {
  issues: {
    /**
     * Validated status change: reads include=allowed_statuses, refuses locally with kind
     * "transition_not_allowed" listing the allowed ids, then updates. Sends nothing when the issue is
     * already in the target status and there are no notes. With `expect`, the same read also asks for
     * journals, and the call refuses with kind "conflict" when the issue has journals the caller has not seen.
     */
    transition(
      input: { issue_id: number; status_id: number; notes?: string; expect?: JournalProof },
      options?: CallOptions,
    ): Promise<void>;
  };
  attachments: AttachmentFiles;
}

type ExtraHttpMethods = HttpMethodOfEvery<
  Extras,
  {
    issues: { transition: "PUT" };
    attachments: { upload: "POST"; download: "GET"; thumbnail: "GET" };
  }
>;

type HttpMethodOfEvery<T, M extends { [N in keyof T]: { [K in keyof T[N]]: HttpMethod } }> = M;

export type WritesWithoutPost<T> = {
  [A in keyof T]: [Extract<T[A], "PUT" | "PATCH">] extends [never]
    ? never
    : "POST" extends T[A]
      ? never
      : A;
}[keyof T];
export const everyPutOrPatchModeAllowsPost: [WritesWithoutPost<AllowedMethods>] extends [never]
  ? true
  : never = true;

type Shadowed<G, E> = {
  [R in keyof E & keyof G]: keyof E[R] & keyof G[R];
}[keyof E & keyof G];
export const extrasDoNotShadow: [Shadowed<Resources<LatestVersion>, Extras>] extends [never]
  ? true
  : never = true;

/**
 * An untyped request for endpoints the spec does not cover (plugins, new server features). `path` is
 * relative to baseUrl, without a leading slash, e.g. "agile_boards.json". The response is parsed JSON,
 * or undefined for an empty body. Same auth, retries, timeouts, concurrency and errors as typed calls.
 */
export interface RawRequest<M extends HttpMethod = HttpMethod> {
  /** A literal `access` narrows it: only "GET" on a read-only client, no "DELETE" on a no-delete one. */
  method: M;
  path: string;
  query?: Readonly<Record<string, string | number | boolean | ReadonlyArray<string | number>>>;
  /** How an array in `query` is written: `k[]=a&k[]=b` (default), `k=a,b`, or `k=a&k=b`. */
  arrayFormat?: ArrayFormat;
  /**
   * Any JSON value, sent verbatim as application/json: an object, array, string, number, boolean or
   * null. `undefined` sends no body. A function, symbol, bigint or non-finite number is refused.
   * Not allowed on GET.
   */
  body?: unknown;
}

export type ArrayFormat = "brackets" | "comma" | "repeat";

const ARRAY_STYLES = { brackets: "brackets", comma: "csv", repeat: "repeat" } as const;

export interface Core<V extends RedmineVersion, A extends Access = "full"> {
  /** A derived client sharing the engine and its concurrency limit, e.g. `rm.with({ as: "jsmith" })`. */
  with(defaults: CallOptions): Redmine<V, A>;
  // oxlint-disable-next-line quality/no-unknown-returns -- the body is whatever Redmine answers; callers narrow it
  request(request: RawRequest<AllowedMethods[A]>, options?: CallOptions): Promise<unknown>;
  readonly version: V | undefined;
}

/**
 * Every operation is `rm.<namespace>.<verb>(input, options?)` with one flat snake_case input. Extras
 * merge into the generated namespaces by name (`rm.issues.transition`, `rm.attachments.upload`). A
 * literal `access` keeps only the methods that send what it allows.
 */
export type Redmine<
  V extends RedmineVersion = LatestVersion,
  A extends Access = "full",
> = Permitted<
  MergeNamespaces<Resources<V>, Extras>,
  MergeNamespaces<HttpMethods, ExtraHttpMethods>,
  AllowedMethods[A]
> &
  Core<V, A>;

type Permitted<T, M, Allowed extends HttpMethod> = HttpMethod extends Allowed
  ? T
  : {
      [N in keyof T]: {
        [K in keyof T[N] as M extends Record<N, Record<K, Allowed>> ? K : never]: T[N][K];
      };
    };

type MergeNamespaces<G, E> = {
  [K in keyof G | keyof E]: (K extends keyof G ? G[K] : unknown) &
    (K extends keyof E ? E[K] : unknown);
};

export function createRedmine<
  const V extends RedmineVersion = LatestVersion,
  const A extends Access = "full",
>(config: RedmineConfig<V, A>): Redmine<V, A> {
  const resolved = resolveConfig(config);
  const engine = createEngine(resolved, { currentUser: ops.getCurrentUser });
  const uploading = createUploadingCall(engine, ops.uploadAttachmentFile);
  const call = createJournalCheck(engine, ops.getIssue, (op, input, options, before) =>
    uploadKey(op) === undefined
      ? engine.dispatch(op, input, options, before)
      : uploading(op, input, options, before),
  );

  const build = (defaults: CallOptions): Redmine<V, A> => {
    const merge = (options?: CallOptions): CallOptions => ({ ...defaults, ...options });
    const namespaces: Record<string, RawRecord> = {};
    for (const [namespace, verbs] of Object.entries(SLOTS)) {
      namespaces[namespace] = Object.fromEntries(
        Object.entries(verbs).map(([verb, op]) => [
          verb,
          (input: unknown, options?: CallOptions) => call(op, input ?? {}, merge(options)),
        ]),
      );
    }
    const extras = extraMethods(engine, merge);
    namespaces.issues = { ...namespaces.issues, ...extras.issues };
    namespaces.attachments = { ...namespaces.attachments, ...extras.attachments };
    const core: Core<V, A> = {
      with: (more) => build({ ...defaults, ...more }),
      request: async (raw, options) => engine.call(rawOp(raw), rawInput(raw), merge(options)),
      version: config.version,
    };
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the namespaces come from the same table as the Redmine type
    return Object.freeze({ ...namespaces, ...core }) as Redmine<V, A>;
  };

  return build({});
}

function extraMethods(engine: Engine, merge: (options?: CallOptions) => CallOptions): Extras {
  const transition = createIssueTransition(engine, { get: ops.getIssue, update: ops.updateIssue });
  const files = createAttachmentFiles(engine, {
    upload: ops.uploadAttachmentFile,
    download: ops.downloadAttachmentFile,
    thumbnail: ops.downloadThumbnail,
  });
  return {
    issues: {
      transition: (input, options) => transition(input, merge(options)),
    },
    attachments: {
      upload: (input, options) => files.upload(input, merge(options)),
      download: (attachment, options) => files.download(attachment, merge(options)),
      thumbnail: (attachment, options) => files.thumbnail(attachment, merge(options)),
    },
  };
}

interface TransitionOps {
  get: Op<string, { issue_id: number; include?: ReadonlyArray<string> }, Promise<unknown>>;
  update: Op<string, { issue_id: number; status_id?: number; notes?: string }, Promise<void>>;
}

export function createIssueTransition(
  engine: Engine,
  { get, update }: TransitionOps,
): Extras["issues"]["transition"] {
  return async ({ issue_id, status_id, notes, expect }, options) => {
    engine.assertAllowed(update, get);
    const last_journal_id =
      expect === undefined ? undefined : readProof(expect, "expect", update.id);
    const include =
      last_journal_id === undefined ? ["allowed_statuses"] : ["journals", "allowed_statuses"];
    const issue = await engine.call(get, { issue_id, include }, options);
    if (last_journal_id !== undefined) {
      checkJournals(issue, { issue_id, last_journal_id }, update.id, get.id);
    }
    const { current, allowed } = readStatuses(issue, get.id);
    const hasNotes = notes !== undefined && notes !== "";
    if (current === status_id && !hasNotes) {
      return;
    }
    if (current !== status_id && allowed !== undefined && !allowed.includes(status_id)) {
      throw new RedmineError(
        { kind: "transition_not_allowed", wanted: status_id, allowed },
        { op: update.id },
      );
    }
    await engine.call(update, { issue_id, status_id, ...(hasNotes ? { notes } : {}) }, options);
  };
}

function idOf(value: unknown): number | undefined {
  return isRecord(value) && typeof value.id === "number" ? value.id : undefined;
}

function readStatuses(issue: unknown, op: string) {
  if (!isRecord(issue)) {
    throw new RedmineError(
      { kind: "protocol", reason: "bad_json", hint: "the issue response is not an object" },
      { op },
    );
  }
  const { status, allowed_statuses: allowed } = issue;
  return {
    current: idOf(status),
    allowed: Array.isArray(allowed) ? allowed.flatMap((s) => idOf(s) ?? []) : undefined,
  };
}

function rawOp(raw: RawRequest): Op {
  if (raw.body !== undefined && raw.method === "GET") {
    throw invalidInput("a GET request cannot carry a body");
  }
  const arrays = own(ARRAY_STYLES, raw.arrayFormat ?? "brackets");
  if (arrays === undefined) {
    throw invalidInput('arrayFormat must be "brackets", "comma" or "repeat"');
  }
  const query = Object.fromEntries(
    Object.entries(raw.query ?? {}).map(
      ([key, value]) => [key, Array.isArray(value) ? arrays : "scalar"] as const,
    ),
  );
  return {
    id: "request",
    method: raw.method,
    path: raw.path,
    pathParams: [],
    query,
    filters: {},
    customFieldFilters: false,
    body: raw.body === undefined ? null : { kind: "value", key: bodyKey(query) },
    response: { kind: "item", unwrap: null },
    includes: [],
    since: VERSIONS[0],
    until: null,
    safety: raw.method === "GET" ? "read" : raw.method === "DELETE" ? "idempotent" : "write",
    stability: "stable",
  };
}

function rawInput(raw: RawRequest): RawRecord {
  const query = raw.query ?? {};
  return raw.body === undefined ? { ...query } : { ...query, [bodyKey(query)]: raw.body };
}

function bodyKey(query: Readonly<RawRecord>): string {
  let key = "body";
  while (Object.hasOwn(query, key)) {
    key = `_${key}`;
  }
  return key;
}
