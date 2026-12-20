import * as fc from "fast-check";
import { expect, test, vi } from "vite-plus/test";
import { createRedmine, RedmineError } from "../../src/index.ts";
import type { Redmine } from "../../src/index.ts";
import { reach, settings, timeout } from "../properties.ts";

const STATES = [
  "waited for a slot",
  "backoff retry",
  "Retry-After retry",
  "Retry-After capped",
  "zero delay retry",
  "retries exhausted",
  "retried on 502",
  "retried on 503",
  "retried on 504",
  "Retry-After on a 5xx",
  "write not retried on a 5xx",
  "write retried on 429",
  "stream not retried",
  "timeout",
  "timeout retried",
  "network retried",
  "cancelled while waiting",
  "cancelled in flight",
  "cancelled while sleeping",
] as const;

type Reached = (typeof STATES)[number];
type Kind = "get" | "delete" | "create" | "upload";
type Outcome = "ok" | 502 | 503 | 504 | "limited" | "refused" | "network";

interface Answer {
  outcome: Outcome;
  retryAfter: number | undefined;
}

interface Policy {
  maxConcurrent: number;
  attempts: number;
  baseMs: number;
  maxMs: number;
  timeoutMs: number;
  jitter: number;
}

interface Settled {
  kind: string;
  at: number;
}

interface ModelCall {
  kind: Kind;
  state: "waiting" | "inflight" | "sleeping" | "settled";
  retries: number;
  timer: number | undefined;
  result: Settled | undefined;
}

interface ModelTimer {
  id: number;
  due: number;
  call: number;
  type: "timeout" | "wake";
}

interface Model {
  readonly policy: Policy;
  now: number;
  seq: number;
  calls: Array<ModelCall>;
  timers: Array<ModelTimer>;
  inflight: Array<number>;
  seen: number;
  reached: Set<Reached>;
}

interface Sent {
  call: number;
  at: number;
  inFlight: number;
}

interface Pending {
  call: number;
  resolve: (response: Response) => void;
  reject: (error: unknown) => void;
}

interface Real {
  readonly rm: Redmine;
  readonly clock: HandMovedClock;
  readonly sent: Array<Sent>;
  readonly pending: Array<Pending>;
  readonly settled: Map<number, Settled>;
  readonly cancels: Map<number, { abort: () => void; cancelledAt?: number }>;
}

type Step = fc.AsyncCommand<Model, Real>;

class HandMovedClock {
  now = 0;
  private seq = 0;
  private readonly timers = new Map<number, { due: number; run: () => void }>();

  setTimeout = (run: () => void, ms = 0): number => {
    const id = ++this.seq;
    this.timers.set(id, { due: this.now + Math.max(0, ms), run });
    return id;
  };

  clearTimeout = (id: number | undefined): void => {
    if (id !== undefined) {
      this.timers.delete(id);
    }
  };

  async advanceTo(until: number): Promise<void> {
    for (;;) {
      await settle();
      let next: [number, { due: number; run: () => void }] | undefined;
      for (const entry of this.timers) {
        const [, timer] = entry;
        if (timer.due <= until && (next === undefined || timer.due < next[1].due)) {
          next = entry;
        }
      }
      if (next === undefined) {
        break;
      }
      this.timers.delete(next[0]);
      this.now = next[1].due;
      next[1].run();
    }
    this.now = until;
    await settle();
  }
}

const EVENT_LOOP_TURNS_FOR_PROMISE_CHAINS = 3;

async function settle(): Promise<void> {
  for (let turn = 0; turn < EVENT_LOOP_TURNS_FOR_PROMISE_CHAINS; turn++) {
    await new Promise<void>((resolve) => {
      setImmediate(resolve);
    });
  }
}

function step(
  label: string,
  check: (model: Readonly<Model>) => boolean,
  run: (model: Model, real: Real) => Promise<void>,
): Step {
  return { check, run, toString: () => label };
}

const SETTLED_KIND: Record<Exclude<Outcome, "ok">, string> = {
  502: "http",
  503: "http",
  504: "http",
  limited: "http",
  refused: "validation",
  network: "network",
};

function addTimer(model: Model, call: number, type: ModelTimer["type"], ms: number): void {
  const id = ++model.seq;
  model.timers.push({ id, due: model.now + ms, call, type });
  model.calls[call]!.timer = id;
}

function dropTimer(model: Model, call: number): void {
  const id = model.calls[call]!.timer;
  model.timers = model.timers.filter((timer) => timer.id !== id);
  model.calls[call]!.timer = undefined;
}

function finish(model: Model, call: number, kind: string): void {
  const entry = model.calls[call]!;
  entry.state = "settled";
  entry.result = { kind, at: model.now };
}

function leaveSlot(model: Model, call: number): void {
  model.inflight = model.inflight.filter((other) => other !== call);
  dropTimer(model, call);
}

type Failure = Exclude<Outcome, "ok"> | "timeout";

const isIdempotent = (kind: Kind) => kind === "get" || kind === "delete";

function isRetryable(kind: Kind, error: Failure): boolean {
  const transient = typeof error === "number" || error === "network" || error === "timeout";
  return error === "limited" || (transient && isIdempotent(kind));
}

function failed(model: Model, call: number, error: Failure, retryAfter: number | undefined): void {
  const entry = model.calls[call]!;
  leaveSlot(model, call);
  const { attempts, baseMs, maxMs, jitter } = model.policy;
  const idempotent = isIdempotent(entry.kind);
  const retryable = isRetryable(entry.kind, error);
  if (entry.kind === "upload" && retryable) {
    model.reached.add("stream not retried");
  }
  if (typeof error === "number" && !idempotent) {
    model.reached.add("write not retried on a 5xx");
  }
  if (!retryable || entry.kind === "upload" || entry.retries >= attempts) {
    if (retryable && entry.kind !== "upload") {
      model.reached.add("retries exhausted");
    }
    finish(model, call, error === "timeout" ? "timeout" : SETTLED_KIND[error]);
    return;
  }
  const backoff = jitter * baseMs * 2 ** entry.retries;
  const delay = Math.min(maxMs, retryAfter === undefined ? backoff : retryAfter * 1000);
  model.reached.add(retryAfter === undefined ? "backoff retry" : "Retry-After retry");
  if (retryAfter !== undefined && retryAfter * 1000 > maxMs) {
    model.reached.add("Retry-After capped");
  }
  if (delay === 0) {
    model.reached.add("zero delay retry");
  }
  if (error === "timeout") {
    model.reached.add("timeout retried");
  }
  if (error === "network") {
    model.reached.add("network retried");
  }
  if (typeof error === "number") {
    model.reached.add(`retried on ${error}`);
    if (retryAfter !== undefined) {
      model.reached.add("Retry-After on a 5xx");
    }
  }
  if (error === "limited" && !idempotent) {
    model.reached.add("write retried on 429");
  }
  entry.retries++;
  entry.state = "sleeping";
  addTimer(model, call, "wake", delay);
}

function adoptRequestsSentNow(model: Model, real: Real): void {
  checkWhatTransportSaw(model, real);
  const { maxConcurrent, timeoutMs } = model.policy;
  while (model.seen < real.sent.length && real.sent[model.seen]!.at === model.now) {
    const { call } = real.sent[model.seen]!;
    model.seen++;
    expect(model.calls[call]?.state, "a call sends only when it is due to").toBe("waiting");
    expect(model.inflight.length, "never more than maxConcurrent requests in flight").toBeLessThan(
      maxConcurrent,
    );
    model.calls[call]!.state = "inflight";
    model.inflight.push(call);
    addTimer(model, call, "timeout", timeoutMs);
  }
  const waiting = model.calls.filter((entry) => entry.state === "waiting").length;
  if (waiting > 0 && model.inflight.length === maxConcurrent) {
    model.reached.add("waited for a slot");
  }
  expect(
    { waiting: waiting > 0, free: model.inflight.length < maxConcurrent },
    "a call that is due sends at once when a slot is free",
  ).not.toEqual({ waiting: true, free: true });
}

function checkWhatTransportSaw(model: Model, real: Real): void {
  for (const { call, inFlight } of real.sent) {
    expect(
      inFlight,
      `call ${call}: never more than maxConcurrent requests in flight`,
    ).toBeLessThanOrEqual(model.policy.maxConcurrent);
  }
  for (const [call, entry] of model.calls.entries()) {
    const sends = real.sent.filter((sent) => sent.call === call);
    if (entry.kind === "upload") {
      expect(
        sends.length,
        `call ${call}: a ReadableStream body is sent once at most`,
      ).toBeLessThanOrEqual(1);
    }
    const cancelledAt = real.cancels.get(call)?.cancelledAt;
    if (cancelledAt !== undefined) {
      expect(
        sends.filter((sent) => sent.at > cancelledAt).length,
        `call ${call}: a cancelled call sends nothing more`,
      ).toBe(0);
    }
  }
}

function compareAfterInstant(model: Model, real: Real): void {
  checkWhatTransportSaw(model, real);
  expect(
    real.sent.slice(model.seen),
    "the client sends only the requests the policy owes, when it owes them",
  ).toEqual([]);
  const expected = new Map(
    model.calls.flatMap((entry, call) =>
      entry.result === undefined ? [] : [[call, entry.result] as const],
    ),
  );
  expect(
    real.settled,
    "every call settles once, with the outcome the policy owes, when it owes it",
  ).toEqual(expected);
}

function responseFor(kind: Kind, { outcome, retryAfter }: Answer): Response | TypeError {
  switch (outcome) {
    case "ok":
      return kind === "delete"
        ? new Response(null, { status: 204 })
        : Response.json(
            kind === "upload"
              ? { upload: { id: 1, token: "1.abc" } }
              : { issue: { id: 1, subject: "Printer" } },
            { status: kind === "get" ? 200 : 201 },
          );
    case 502:
    case 503:
    case 504:
    case "limited":
      return new Response("busy", {
        status: outcome === "limited" ? 429 : outcome,
        headers: retryAfter === undefined ? {} : { "Retry-After": String(retryAfter) },
      });
    case "refused":
      return Response.json({ errors: ["Subject cannot be blank"] }, { status: 422 });
    case "network":
      return new TypeError("fetch failed");
  }
}

function start(real: Real, call: number, kind: Kind): void {
  const controller = new AbortController();
  const fetch: typeof globalThis.fetch = (_input, init) =>
    new Promise<Response>((resolve, reject) => {
      const signal = init?.signal;
      const leave = () => {
        signal?.removeEventListener("abort", aborted);
        real.pending.splice(real.pending.indexOf(entry), 1);
      };
      const aborted = () => {
        leave();
        reject(signal?.reason);
      };
      const entry: Pending = {
        call,
        resolve: (response) => {
          leave();
          resolve(response);
        },
        reject: (error) => {
          leave();
          reject(error);
        },
      };
      real.pending.push(entry);
      real.sent.push({ call, at: real.clock.now, inFlight: real.pending.length });
      signal?.addEventListener("abort", aborted, { once: true });
    });
  const options = { fetch, signal: controller.signal };
  const calls: Record<Kind, () => Promise<void>> = {
    get: async () => {
      await real.rm.issues.get({ issue_id: 1 }, options);
    },
    delete: async () => {
      await real.rm.issues.delete({ issue_id: 1 }, options);
    },
    create: async () => {
      await real.rm.issues.create({ project_id: 1, subject: "Printer" }, options);
    },
    upload: async () => {
      await real.rm.attachments.upload(
        {
          file: new ReadableStream({
            start(stream) {
              stream.enqueue(new Uint8Array(4));
              stream.close();
            },
          }),
          filename: "log.txt",
        },
        options,
      );
    },
  };
  real.cancels.set(call, { abort: () => controller.abort() });
  const record = (kind: string) => {
    real.settled.set(call, { kind, at: real.clock.now });
  };
  void calls[kind]().then(
    () => record("ok"),
    (error: unknown) => record(RedmineError.is(error) ? error.kind : `thrown ${String(error)}`),
  );
}

async function answer(model: Model, real: Real, index: number, reply: Answer): Promise<void> {
  const call = model.inflight[index]!;
  const pending = real.pending.find((entry) => entry.call === call)!;
  const response = responseFor(model.calls[call]!.kind, reply);
  if (response instanceof TypeError) {
    pending.reject(response);
  } else {
    pending.resolve(response);
  }
  await settle();
  if (reply.outcome === "ok") {
    leaveSlot(model, call);
    finish(model, call, "ok");
  } else {
    failed(
      model,
      call,
      reply.outcome,
      carriesRetryAfter(reply.outcome) ? reply.retryAfter : undefined,
    );
  }
  adoptRequestsSentNow(model, real);
  compareAfterInstant(model, real);
}

async function advance(model: Model, real: Real, ms: number): Promise<void> {
  const until = model.now + ms;
  await real.clock.advanceTo(until);
  const earliest = () =>
    model.timers.reduce<ModelTimer | undefined>(
      (best, timer) =>
        timer.due <= until &&
        (best === undefined ||
          timer.due < best.due ||
          (timer.due === best.due && timer.id < best.id))
          ? timer
          : best,
      undefined,
    );
  for (let next = earliest(); next !== undefined; next = earliest()) {
    model.now = next.due;
    for (let due = earliest(); due !== undefined && due.due === model.now; due = earliest()) {
      const { call, type } = due;
      dropTimer(model, call);
      if (type === "wake") {
        model.calls[call]!.state = "waiting";
      } else {
        model.reached.add("timeout");
        failed(model, call, "timeout", undefined);
      }
    }
    adoptRequestsSentNow(model, real);
  }
  model.now = until;
  compareAfterInstant(model, real);
}

const kinds = fc.constantFrom<Kind>("get", "get", "delete", "create", "upload");

const startStep = kinds.map((kind) =>
  step(
    `start a ${kind}`,
    (model) => model.calls.length < 8,
    async (model, real) => {
      const call = model.calls.length;
      model.calls.push({ kind, state: "waiting", retries: 0, timer: undefined, result: undefined });
      start(real, call, kind);
      await settle();
      adoptRequestsSentNow(model, real);
      compareAfterInstant(model, real);
    },
  ),
);

const carriesRetryAfter = (outcome: Outcome) =>
  outcome === "limited" || typeof outcome === "number";

const answerStep = fc
  .record({
    at: fc.nat({ max: 7 }),
    outcome: fc.constantFrom<Outcome>(
      "ok",
      "ok",
      502,
      503,
      504,
      "limited",
      "limited",
      "refused",
      "network",
    ),
    retryAfter: fc.constantFrom(undefined, 0, 1, 3, 10),
  })
  .map(({ at, outcome, retryAfter }) =>
    step(
      `answer request ${at} with ${outcome}${carriesRetryAfter(outcome) && retryAfter !== undefined ? `, Retry-After ${retryAfter}` : ""}`,
      (model) => model.inflight.length > 0,
      (model, real) => answer(model, real, at % model.inflight.length, { outcome, retryAfter }),
    ),
  );

const cancelStep = fc.nat({ max: 7 }).map((at) =>
  step(
    `cancel call ${at}`,
    (model) => model.calls.length > 0,
    async (model, real) => {
      const call = at % model.calls.length;
      const cancel = real.cancels.get(call)!;
      cancel.cancelledAt ??= real.clock.now;
      cancel.abort();
      await settle();
      const entry = model.calls[call]!;
      if (entry.state !== "settled") {
        model.reached.add(
          entry.state === "waiting"
            ? "cancelled while waiting"
            : entry.state === "inflight"
              ? "cancelled in flight"
              : "cancelled while sleeping",
        );
        leaveSlot(model, call);
        finish(model, call, "aborted");
      }
      adoptRequestsSentNow(model, real);
      compareAfterInstant(model, real);
    },
  ),
);

const advanceStep = fc.constantFrom(1, 150, 1000, 2500, 6000).map((ms) =>
  step(
    `advance ${ms} ms`,
    () => true,
    (model, real) => advance(model, real, ms),
  ),
);

const commands = [
  startStep,
  startStep,
  answerStep,
  answerStep,
  answerStep,
  cancelStep,
  advanceStep,
  advanceStep,
];

const MAX_DRAIN_ROUNDS = 100;

async function drain(model: Model, real: Real): Promise<void> {
  for (
    let round = 0;
    round < MAX_DRAIN_ROUNDS && model.calls.some((entry) => entry.state !== "settled");
    round++
  ) {
    await (model.inflight.length > 0
      ? answer(model, real, 0, { outcome: "ok", retryAfter: undefined })
      : advance(model, real, model.policy.maxMs + 1));
  }
  expect(
    [...model.calls.keys()].filter((call) => !real.settled.has(call)),
    "every call settles",
  ).toEqual([]);
}

test(
  "the client keeps the reference model's limit, retries and cancellation",
  async () => {
    const reached = reach(STATES);
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          maxConcurrent: fc.constantFrom(1, 2, 3),
          attempts: fc.constantFrom(0, 1, 2, 3),
          baseMs: fc.constantFrom(100, 250),
          maxMs: fc.constantFrom(300, 2000, 5000),
          timeoutMs: fc.constantFrom(6000, 9000),
          jitter: fc.constantFrom(0, 0.5, 0.999),
        }),
        fc.commands(commands, { maxCommands: 40, size: "max" }),
        async (policy, steps) => {
          const clock = new HandMovedClock();
          vi.stubGlobal("setTimeout", clock.setTimeout);
          vi.stubGlobal("clearTimeout", clock.clearTimeout);
          vi.spyOn(Date, "now").mockImplementation(() => clock.now);
          vi.spyOn(Math, "random").mockReturnValue(policy.jitter);
          const real: Real = {
            rm: createRedmine({
              baseUrl: "https://tracker.example.com",
              auth: { apiKey: "secret-key" },
              maxConcurrent: policy.maxConcurrent,
              timeoutMs: policy.timeoutMs,
              retry: { attempts: policy.attempts, baseMs: policy.baseMs, maxMs: policy.maxMs },
            }),
            clock,
            sent: [],
            pending: [],
            settled: new Map(),
            cancels: new Map(),
          };
          const model: Model = {
            policy,
            now: 0,
            seq: 0,
            calls: [],
            timers: [],
            inflight: [],
            seen: 0,
            reached: new Set(),
          };
          try {
            await fc.asyncModelRun(() => ({ model, real }), steps);
            await drain(model, real);
          } finally {
            vi.restoreAllMocks();
            vi.unstubAllGlobals();
          }
          reached.history(model.reached);
        },
      ),
      settings({ runs: 150, because: "each run drives up to 40 calls, answers and clock steps" }),
    );
    reached.expectEvery();
  },
  timeout,
);
