import { VERSIONS } from "../generated/versions.ts";
import { allows, credentialsIn, DEFAULT_RETRY, resolveRetry, timerMs } from "./config.ts";
import type { CallOptions, ResolvedConfig, RetryPolicy, SdkEvent } from "./config.ts";
import { isRedmineError, RedmineError } from "./errors.ts";
import { singleUseStreams, toDownload } from "./files.ts";
import type { Download } from "./files.ts";
import { createAdminGuard } from "./impersonation.ts";
import type { JsonValue } from "./json.ts";
import { createListing } from "./listing.ts";
import type { FetchPage, Listing, ListControls, Page } from "./listing.ts";
import type { Op, InputOf, ReturnOf } from "./op.ts";
import { eventError, eventUrl } from "./redact.ts";
import { invalidInput, isRecord } from "./util.ts";
import { isAvailable } from "./version.ts";
import { decode, decodePage, deletedBy, interpret, planRequest, retryDecision } from "./wire.ts";
import type { Plan } from "./wire.ts";
import type { RawRecord } from "./raw.ts";

export type Settled = JsonValue | Page<JsonValue> | Download | undefined;

export type Dispatched = Listing<JsonValue> | Promise<Settled>;

export interface Engine {
  readonly config: ResolvedConfig;
  call<O extends Op>(op: O, input: InputOf<O>, options?: CallOptions): ReturnOf<O>;
  /** `before` runs once the local checks pass, before the first attempt. */
  dispatch(op: Op, input: unknown, options: CallOptions, before?: () => Promise<void>): Dispatched;
  assertAllowed(...steps: ReadonlyArray<Op>): void;
  checkDeletion(op: Op, plan: Plan, options: CallOptions): Promise<RedmineError | undefined>;
}

export interface EngineOps {
  currentUser: Op;
}

interface Parsed {
  readonly body: "parsed";
  readonly value: JsonValue | undefined;
}

interface Unread {
  readonly body: "unread";
  readonly response: Response;
}

type Delivered = Parsed | Unread;

interface Failed {
  error: RedmineError;
  sent: Record<string, string>;
  retryAfterMs: number | undefined;
}

function listControls(input: Readonly<RawRecord>) {
  const { sort, pageSize, paging, ...request } = input;
  if (sort !== undefined && typeof sort !== "string") {
    throw invalidInput("sort must be a string");
  }
  if (pageSize !== undefined && typeof pageSize !== "number") {
    throw invalidInput("pageSize must be a number");
  }
  if (paging !== undefined && paging !== "offset" && paging !== "keyset") {
    throw invalidInput('paging must be "offset" or "keyset"');
  }
  const controls: ListControls = {
    where: request.where,
    query_id: request.query_id,
    sort,
    pageSize,
    paging,
  };
  return { controls, request };
}

export function createEngine(config: ResolvedConfig, { currentUser }: EngineOps): Engine {
  const limiter = createLimiter(config.maxConcurrent);
  const adminGuard = createAdminGuard(async () => {
    const { value } = await run(currentUser, {}, {}, undefined, "parsed");
    const user = decode(currentUser, value, false);
    return isRecord(user) && user.admin === true;
  });

  function emit(event: SdkEvent): void {
    notifyObserver(() => config.onEvent?.(event));
  }

  function refusal(op: Op): RedmineError | undefined {
    const { access, version } = config;
    if (access !== "full" && !allows(access, op.method)) {
      return new RedmineError({ kind: "access_denied", access, method: op.method }, { op: op.id });
    }
    if (version === undefined || isAvailable(version, op.since, op.until)) {
      return undefined;
    }
    return new RedmineError(
      { kind: "unsupported_version", declared: version, since: op.since, until: op.until },
      { op: op.id },
    );
  }

  async function checkDeletion(
    op: Op,
    plan: Plan,
    options: CallOptions,
  ): Promise<RedmineError | undefined> {
    const { access } = config;
    if (access === "full") {
      return undefined;
    }
    const deleting = deletedBy(config.base, plan);
    if (deleting === undefined) {
      return undefined;
    }
    const { unless } = deleting;
    if (unless !== undefined) {
      const { value } = await run(unless.read, {}, options, undefined, "parsed");
      if (unless.keeps(decode(unless.read, value, false))) {
        return undefined;
      }
    }
    return new RedmineError(
      { kind: "access_denied", access, method: op.method, deletes: deleting.effect },
      { op: op.id },
    );
  }

  function fail(op: Op, error: RedmineError, sent: Readonly<Record<string, string>> = {}): never {
    if (config.onEvent !== undefined) {
      emit({
        type: "error",
        op: op.id,
        error: eventError(error, config.base, credentialsIn(sent)),
      });
    }
    throw error;
  }

  async function attempt(
    op: Op,
    plan: Plan,
    options: CallOptions,
    timeoutMs: number,
    attemptNo: number,
    body: Delivered["body"],
  ): Promise<Delivered | Failed> {
    const release = await limiter.acquire(options.signal, op.id);
    const timeout = new AbortController();
    const timer = setTimeout(() => timeout.abort(), timeoutMs);
    const signal = options.signal
      ? AbortSignal.any([options.signal, timeout.signal])
      : timeout.signal;
    let sent = plan.headers;
    const credentials = config.auth.headers().catch((error: unknown) => {
      const message = error instanceof Error ? error.message : "token() failed";
      throw new RedmineError({ kind: "credentials", message }, { op: op.id, cause: error });
    });
    try {
      sent = { ...sent, ...(await untilAborted(credentials, signal)) };
      const init: RequestInit & { duplex?: "half" } = {
        method: plan.method,
        headers: sent,
        signal,
        redirect: "manual",
        ...(plan.body === undefined ? {} : { body: plan.body }),
        ...(plan.body instanceof ReadableStream ? { duplex: "half" } : {}),
      };
      let request = init;
      let url = plan.url;
      let bare = false;
      for (let hops = 0; ; hops++) {
        if (config.onEvent !== undefined) {
          emit({
            type: "request",
            op: op.id,
            method: plan.method,
            url: eventUrl(url, config.base, credentialsIn(sent)),
            attempt: attemptNo,
          });
        }
        const started = Date.now();
        singleUseStreams.markSent(plan.body);
        const response = await (options.fetch ?? config.fetch)(url.href, request);
        emit({
          type: "response",
          op: op.id,
          status: response.status,
          ms: Date.now() - started,
          attempt: attemptNo,
        });
        notifyObserver(() => options.onResponse?.({ status: response.status }));
        const ok = response.status >= 200 && response.status < 300;
        if (body === "unread" && ok) {
          return { body, response };
        }
        const outcome = interpret(op, {
          status: response.status,
          type: response.type,
          contentType: response.headers.get("content-type"),
          text: await response.text(),
          location: response.headers.get("location"),
          url,
          base: config.base,
          hops,
          bare,
          requestId: response.headers.get("x-request-id"),
          switchUser: options.as,
          lockVersion: plan.lockVersion,
        });
        switch (outcome.type) {
          case "ok":
            return { body: "parsed", value: outcome.value };
          case "fail":
            return { error: outcome.error, sent, retryAfterMs: retryAfter(response) };
          case "follow":
            ({ url, bare } = outcome);
            request = bare ? { ...init, headers: { Accept: "*/*" }, credentials: "omit" } : init;
        }
      }
    } catch (error) {
      return {
        error: classify(op, error, options.signal, timeout.signal, timeoutMs),
        sent,
        retryAfterMs: undefined,
      };
    } finally {
      clearTimeout(timer);
      release();
    }
  }

  function run(
    op: Op,
    input: Readonly<RawRecord>,
    options: CallOptions,
    query: Readonly<Record<string, string>> | undefined,
    body: "parsed",
    before?: () => Promise<void>,
  ): Promise<Parsed>;
  function run(
    op: Op,
    input: Readonly<RawRecord>,
    options: CallOptions,
    query: Readonly<Record<string, string>> | undefined,
    body: "unread",
  ): Promise<Unread>;
  async function run(
    op: Op,
    input: Readonly<RawRecord>,
    options: CallOptions,
    query: Readonly<Record<string, string>> | undefined,
    body: Delivered["body"],
    before?: () => Promise<void>,
  ): Promise<Delivered> {
    const plan = planRequest(config.base, op, input, {
      query,
      ...(options.as === undefined ? {} : { as: options.as }),
    });
    const timeoutMs =
      options.timeoutMs === undefined
        ? config.timeoutMs
        : timerMs("timeoutMs", options.timeoutMs, op.id);
    const deleting = await checkDeletion(op, plan, options);
    if (deleting) {
      throw deleting;
    }
    if (
      options.as !== undefined &&
      !(await abortable(adminGuard.isAdmin(), options.signal, op.id))
    ) {
      return fail(
        op,
        new RedmineError(
          { kind: "switch_user_rejected", login: options.as, reason: "not_admin" },
          { op: op.id },
        ),
      );
    }
    await before?.();
    const policy = callPolicy(options);
    let retries = 0;
    let attemptNo = 0;
    let replayed = false;
    for (;;) {
      const result = await attempt(op, plan, options, timeoutMs, ++attemptNo, body);
      if (!("error" in result)) {
        return result;
      }

      let { error } = result;
      if (error.kind === "unauthorized" && !replayed && plan.replayable) {
        let changed: boolean;
        try {
          changed = await abortable(config.auth.onUnauthorized(result.sent), options.signal, op.id);
        } catch (refreshError) {
          if (RedmineError.is(refreshError, "aborted") && options.signal?.aborted) {
            return fail(op, refreshError);
          }
          return fail(
            op,
            new RedmineError(error.data, { op: op.id, cause: refreshError }),
            result.sent,
          );
        }
        if (changed) {
          replayed = true;
          continue;
        }
      }
      error = withHint(op, error);
      const decision = policy
        ? retryDecision(op, error, retries, policy, plan.replayable, result.retryAfterMs)
        : { retry: false as const };
      if (!decision.retry) {
        return fail(op, error, result.sent);
      }
      emit({
        type: "retry",
        op: op.id,
        attempt: attemptNo,
        delay_ms: decision.delayMs,
        reason: error.kind,
      });
      await sleep(decision.delayMs, options.signal, op.id);
      retries++;
    }
  }

  function callPolicy(options: CallOptions): RetryPolicy | null {
    if (options.retry === undefined) {
      return config.retry;
    }
    if (options.retry === false) {
      return null;
    }
    return resolveRetry({ ...(config.retry ?? DEFAULT_RETRY), ...options.retry });
  }

  function withHint(op: Op, error: RedmineError): RedmineError {
    const { data } = error;
    const newerThanOldest = VERSIONS.indexOf(op.since) > 0;
    if (data.kind !== "not_found" || config.version !== undefined || !newerThanOldest) {
      return error;
    }
    const hint = `${op.id} exists since Redmine ${op.since}; this server may be older. Declare \`version\` to get a typed refusal instead of a 404.`;
    return new RedmineError(
      { ...data, hint },
      {
        op: op.id,
        ...(error.request_id === undefined ? {} : { request_id: error.request_id }),
        cause: error.cause,
      },
    );
  }

  async function execute(
    op: Op,
    input: Readonly<RawRecord>,
    options: CallOptions,
    query?: Readonly<Record<string, string>>,
    before?: () => Promise<void>,
  ): Promise<JsonValue | undefined> {
    const { value } = await run(op, input, options, query, "parsed", before);
    return value;
  }

  function dispatch(
    op: Op,
    input: unknown,
    options: CallOptions,
    before?: () => Promise<void>,
  ): Dispatched {
    const refused = refusal(op);
    const asRecord = (): Readonly<RawRecord> => {
      if (input === undefined || input === null) {
        return {};
      }
      if (isRecord(input)) {
        return input;
      }
      throw invalidInput("input must be an object", op.id);
    };
    const response = op.response;
    if (response.kind === "list") {
      let controls: ListControls = {};
      let request: Readonly<RawRecord> = {};
      let problem = refused;
      try {
        ({ controls, request } = listControls(asRecord()));
      } catch (error) {
        problem ??= isRedmineError(error) ? error : undefined;
        if (problem === undefined) {
          throw error;
        }
      }
      const paged = response.paged;
      const fetchPage: FetchPage<JsonValue> = async ({ offset, limit, extra }) => {
        if (problem) {
          throw problem;
        }
        const query = paged ? { ...extra, offset: String(offset), limit: String(limit) } : extra;
        return decodePage(op, await execute(op, request, options, query), config.normalize);
      };
      return createListing(op, controls, fetchPage);
    }
    const start = async (): Promise<Settled> => {
      if (refused) {
        throw refused;
      }
      const record = asRecord();
      if (response.kind === "binary") {
        const filename = typeof record.filename === "string" ? record.filename : undefined;
        const { response } = await run(op, record, options, undefined, "unread");
        return toDownload(response, filename);
      }
      return decode(op, await execute(op, record, options, undefined, before), config.normalize);
    };
    return start();
  }

  function assertAllowed(...steps: ReadonlyArray<Op>): void {
    for (const step of steps) {
      const refused = refusal(step);
      if (refused) {
        throw refused;
      }
    }
  }

  return {
    config,
    call: <O extends Op>(op: O, input: InputOf<O>, options: CallOptions = {}): ReturnOf<O> =>
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- dispatch runs this op, so it resolves to the op's return type
      dispatch(op, input, options) as ReturnOf<O>,
    dispatch,
    assertAllowed,
    checkDeletion,
  };
}

function notifyObserver(observe: () => void): void {
  try {
    observe();
  } catch {
    // An observer's error must not fail the call it observes.
  }
}

function classify(
  op: Op,
  cause: unknown,
  caller: AbortSignal | undefined,
  timeout: AbortSignal,
  timeoutMs: number,
): RedmineError {
  if (caller?.aborted) {
    return new RedmineError({ kind: "aborted" }, { op: op.id, cause });
  }
  if (isRedmineError(cause)) {
    return cause;
  }
  if (timeout.aborted) {
    return new RedmineError({ kind: "timeout", after_ms: timeoutMs }, { op: op.id, cause });
  }
  const message = cause instanceof Error ? cause.message : "fetch failed";
  return new RedmineError({ kind: "network", message }, { op: op.id, cause });
}

function retryAfter(response: Response): number | undefined {
  const raw = response.headers.get("retry-after")?.trim();
  if (!raw) {
    return undefined;
  }
  const ms = /^\d+$/.test(raw) ? Number(raw) * 1000 : Date.parse(raw) - Date.now();
  return Number.isFinite(ms) ? Math.max(0, ms) : undefined;
}

function untilAborted<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const aborted = (): void => reject(signal.reason);
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", aborted));
    if (signal.aborted) {
      aborted();
    } else {
      signal.addEventListener("abort", aborted, { once: true });
    }
  });
}

function abortable<T>(
  promise: Promise<T>,
  signal: AbortSignal | undefined,
  op: string,
): Promise<T> {
  if (signal === undefined) {
    return promise;
  }
  return untilAborted(promise, signal).catch((error: unknown) => {
    throw signal.aborted && error === signal.reason
      ? new RedmineError({ kind: "aborted" }, { op })
      : error;
  });
}

function sleep(ms: number, signal: AbortSignal | undefined, op: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const aborted = (): void => reject(new RedmineError({ kind: "aborted" }, { op }));
    if (signal?.aborted) {
      aborted();
      return;
    }
    const onAbort = (): void => {
      clearTimeout(timer);
      aborted();
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

interface Limiter {
  acquire(signal: AbortSignal | undefined, op: string): Promise<() => void>;
}

function createLimiter(max: number): Limiter {
  let active = 0;
  const queue: Array<() => void> = [];

  const release = (): (() => void) => {
    let done = false;
    return () => {
      if (done) {
        return;
      }
      done = true;
      active--;
      queue.shift()?.();
    };
  };

  return {
    acquire(signal, op) {
      const aborted = (): RedmineError => new RedmineError({ kind: "aborted" }, { op });
      if (signal?.aborted) {
        return Promise.reject(aborted());
      }
      if (active < max) {
        active++;
        return Promise.resolve(release());
      }
      return new Promise((resolve, reject) => {
        const grant = (): void => {
          signal?.removeEventListener("abort", onAbort);
          active++;
          resolve(release());
        };
        const onAbort = (): void => {
          queue.splice(queue.indexOf(grant), 1);
          reject(aborted());
        };
        queue.push(grant);
        signal?.addEventListener("abort", onAbort, { once: true });
      });
    },
  };
}
