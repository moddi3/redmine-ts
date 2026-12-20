import * as fc from "fast-check";
import { expect, test, vi } from "vite-plus/test";
import { reach, settings, timeout } from "../../../sdk/tests/properties.ts";
import { createUploadLinks, memoryUploadLinkStore } from "../../src/upload-links.ts";
import type { UploadLinkIssuer, UploadLinkStore } from "../../src/upload-links.ts";

const CAP = 100;
const START_MS = Date.UTC(2026, 0, 5, 9);
const PREFIX = "https://mcp.example.com/mcp/uploads/";
const PEOPLE = ["alice", "bob"] as const;

type Who = 0 | 1;
type Via = "key" | "oauth";
type Presented = "none" | "own" | "sibling" | "other";
type Declared = "honest" | "none" | "understated";
type RedmineAnswer = "ok" | "refuse" | "fail";

interface Config {
  ttlSeconds: number;
  maxBytes: number;
}

interface ModelLink {
  owner: Who;
  via: Via;
  expiresAt: number;
  used: boolean;
}

const STATES = [
  "uploaded",
  "reused",
  "expired",
  "expired at its instant in the memory store",
  "expired at its instant in a store that keeps it",
  "other credential",
  "other token for the same credential",
  "too large by header",
  "too large by stream",
  "exact limit",
  "Redmine refused",
  "Redmine failed",
  "cap refused",
  "cap freed",
  "cap shared by two tokens",
  "race",
  "wrong method",
  "forged",
] as const;

type Reached = (typeof STATES)[number];

interface Model {
  readonly config: Config;
  readonly keeps: boolean;
  now: number;
  links: Array<ModelLink>;
  stored: number;
  handedOut: number;
  reached: Set<Reached>;
}

interface Real {
  readonly issuer: UploadLinkIssuer;
  readonly redmine: FakeRedmine;
  readonly store: { handedOut: number };
  readonly tokens: Array<string>;
}

interface FakeRedmine {
  readonly stored: Array<{ owner: string; bytes: number }>;
  answer: RedmineAnswer;
}

type Step = fc.AsyncCommand<Model, Real>;

function step(
  label: string,
  check: (model: Readonly<Model>) => boolean,
  run: (model: Model, real: Real) => Promise<void>,
): Step {
  return { check, run, toString: () => label };
}

function waiting(model: Model, owner: Who, via?: Via): number {
  return model.links.filter(
    (link) =>
      link.owner === owner &&
      (via === undefined || link.via === via) &&
      !link.used &&
      link.expiresAt > model.now,
  ).length;
}

function markUsedAndExpectStatus(
  model: Model,
  link: ModelLink | undefined,
  { presented, size, declared, answer }: UploadShape,
): number {
  if (link === undefined) {
    return 404;
  }
  if (link.used) {
    model.reached.add("reused");
    return 404;
  }
  link.used = true;
  const expired = link.expiresAt <= model.now;
  if (!expired || model.keeps) {
    model.handedOut++;
  }
  if (expired) {
    model.reached.add("expired");
    if (link.expiresAt === model.now) {
      model.reached.add(
        model.keeps
          ? "expired at its instant in a store that keeps it"
          : "expired at its instant in the memory store",
      );
    }
    return 404;
  }
  if (presented === "other") {
    model.reached.add("other credential");
    return 403;
  }
  if (presented === "sibling") {
    model.reached.add("other token for the same credential");
    return 403;
  }
  const { maxBytes } = model.config;
  if (size > maxBytes) {
    model.reached.add(declared === "honest" ? "too large by header" : "too large by stream");
    return 413;
  }
  if (size === maxBytes) {
    model.reached.add("exact limit");
  }
  if (answer === "refuse") {
    model.reached.add("Redmine refused");
    return 422;
  }
  if (answer === "fail") {
    model.reached.add("Redmine failed");
    return 502;
  }
  model.stored++;
  model.reached.add("uploaded");
  return 201;
}

interface UploadShape {
  presented: Presented;
  size: number;
  declared: Declared;
  answer: RedmineAnswer;
}

const otherVia = (via: Via): Via => (via === "key" ? "oauth" : "key");

/** Each person's one Redmine API key, presented as itself or through an OAuth access token. */
const presentedToken = (who: Who, via: Via) => `${PEOPLE[who]}-${via}`;

function post(
  real: Real,
  token: string,
  { owner, via }: Pick<ModelLink, "owner" | "via">,
  shape: UploadShape,
): Promise<Response> {
  const headers = new Headers();
  if (shape.presented !== "none") {
    const who: Who = shape.presented === "other" ? (owner === 0 ? 1 : 0) : owner;
    const through = shape.presented === "sibling" ? otherVia(via) : via;
    const presented = presentedToken(who, through);
    headers.set(
      through === "key" ? "x-redmine-api-key" : "authorization",
      through === "key" ? presented : `Bearer ${presented}`,
    );
  }
  if (shape.declared === "honest") {
    headers.set("content-length", String(shape.size));
  } else if (shape.declared === "understated") {
    headers.set("content-length", "1");
  }
  real.redmine.answer = shape.answer;
  return real.issuer.serve(
    new Request(PREFIX + token, { method: "POST", headers, body: new Uint8Array(shape.size) }),
    token,
  );
}

function compare(
  model: Readonly<Model>,
  real: Real,
  law: string,
  actual: unknown,
  expected: unknown,
) {
  expect(actual, law).toEqual(expected);
  expect(real.redmine.stored.length, "a refusal leaves no partial state").toBe(model.stored);
  expect(
    real.store.handedOut,
    "a store hands a record out once, and the memory store never at or after its expiry",
  ).toBe(model.handedOut);
}

const CAP_REFUSAL = new RegExp(
  `^this credential has \\d+ upload links waiting and may have ${CAP}, so \\d+ more do not fit\\.`,
);

function refusedByCap(error: unknown): "refused" {
  if (error instanceof Error && CAP_REFUSAL.test(error.message)) {
    return "refused";
  }
  throw error;
}

const pick = fc.nat({ max: 1000 });

const SIZES = ["1 byte", "max - 1", "max", "max + 1", "3 × max"] as const;

const sizeFor = (config: Config, choice: number) =>
  [1, config.maxBytes - 1, config.maxBytes, config.maxBytes + 1, config.maxBytes * 3][choice]!;

const create = fc
  .record({
    who: fc.constantFrom<Who>(0, 1),
    via: fc.constantFrom<Via>("key", "oauth"),
    count: fc.constantFrom(1, 20, 60),
  })
  .map(({ who, via, count }) =>
    step(
      `create ${count} for ${PEOPLE[who]} through ${via === "key" ? "the API key" : "an OAuth token"}`,
      () => true,
      async (model, real) => {
        const fits = waiting(model, who) + count <= CAP;
        const everMine = model.links.filter((link) => link.owner === who).length;
        const made = await real.issuer
          .forCaller({ apiKey: `${PEOPLE[who]}-key` }, presentedToken(who, via))
          .create(Array.from({ length: count }, (_, at) => ({ filename: `f${at}.png` })))
          .then((links) => {
            real.tokens.push(...links.map((link) => link.url.slice(PREFIX.length)));
            return links.length;
          }, refusedByCap);
        if (fits) {
          for (let at = 0; at < count; at++) {
            model.links.push({
              owner: who,
              via,
              expiresAt: model.now + model.config.ttlSeconds * 1000,
              used: false,
            });
          }
          if (everMine + count > CAP) {
            model.reached.add("cap freed");
          }
        } else {
          model.reached.add("cap refused");
          if (waiting(model, who, via) + count <= CAP) {
            model.reached.add("cap shared by two tokens");
          }
        }
        compare(
          model,
          real,
          "a credential holds at most 100 waiting links",
          made,
          fits ? count : "refused",
        );
      },
    ),
  );

const upload = fc
  .record({
    at: pick,
    presented: fc.constantFrom<Presented>("none", "own", "own", "sibling", "other"),
    size: fc.nat({ max: 4 }),
    declared: fc.constantFrom<Declared>("honest", "none", "understated"),
    answer: fc.constantFrom<RedmineAnswer>("ok", "ok", "refuse", "fail"),
  })
  .map(({ at, presented, size, declared, answer }) =>
    step(
      `upload ${SIZES[size]} through link ${at} (credential: ${presented}, length: ${declared}, Redmine: ${answer})`,
      (model) => model.links.length > 0,
      async (model, real) => {
        const index = at % model.links.length;
        const link = model.links[index]!;
        const shape = { presented, size: sizeFor(model.config, size), declared, answer };
        const response = await post(real, real.tokens[index]!, link, shape);
        const expected = markUsedAndExpectStatus(model, link, shape);
        compare(
          model,
          real,
          "a link uploads once, before it expires, within its limits",
          response.status,
          expected,
        );
        if (expected === 201) {
          expect(real.redmine.stored.at(-1), "the upload runs as the user who asked").toEqual({
            owner: `${PEOPLE[link.owner]}-key`,
            bytes: shape.size,
          });
        }
      },
    ),
  );

const commands = [
  create,
  create,
  upload,
  upload,
  upload,
  pick.map((at) =>
    step(
      `upload twice at once through link ${at}`,
      (model) => model.links.length > 0,
      async (model, real) => {
        const index = at % model.links.length;
        const link = model.links[index]!;
        const shape: UploadShape = {
          presented: "own",
          size: 1,
          declared: "honest",
          answer: "ok",
        };
        const statuses = await Promise.all([
          post(real, real.tokens[index]!, link, shape),
          post(real, real.tokens[index]!, link, shape),
        ]);
        const first = markUsedAndExpectStatus(model, link, shape);
        const second = markUsedAndExpectStatus(model, link, shape);
        if (first === 201) {
          model.reached.add("race");
        }
        compare(
          model,
          real,
          "of two uploads at once through one link, at most one gets through",
          statuses.map((response) => response.status).sort((a, b) => a - b),
          [first, second].sort((a, b) => a - b),
        );
      },
    ),
  ),
  pick.map((at) =>
    step(
      `GET link ${at}`,
      (model) => model.links.length > 0,
      async (model, real) => {
        const token = real.tokens[at % model.links.length]!;
        const response = await real.issuer.serve(new Request(PREFIX + token), token);
        model.reached.add("wrong method");
        compare(model, real, "another method leaves the link working", response.status, 405);
      },
    ),
  ),
  fc.constant(
    step(
      "upload through a forged link",
      () => true,
      async (model, real) => {
        const token = "A".repeat(43);
        const shape: UploadShape = { presented: "none", size: 1, declared: "honest", answer: "ok" };
        const response = await post(real, token, { owner: 0, via: "key" }, shape);
        model.reached.add("forged");
        compare(
          model,
          real,
          "an unknown link refuses",
          response.status,
          markUsedAndExpectStatus(model, undefined, shape),
        );
      },
    ),
  ),
  fc.constantFrom("second", "ttl-1", "ttl", "ttl+1").map((by) =>
    step(
      `advance ${by}`,
      () => true,
      async (model) => {
        const { ttlSeconds } = model.config;
        const seconds = {
          second: 1,
          "ttl-1": ttlSeconds - 1,
          ttl: ttlSeconds,
          "ttl+1": ttlSeconds + 1,
        }[by];
        model.now += seconds * 1000;
        vi.setSystemTime(model.now);
      },
    ),
  ),
];

function fakeRedmine(redmine: FakeRedmine): typeof fetch {
  return async (input, init) => {
    const request = new Request(input, init);
    const owner = request.headers.get("x-redmine-api-key") ?? "";
    const bytes = (await request.arrayBuffer()).byteLength;
    const { answer, stored } = redmine;
    if (answer === "refuse") {
      return Response.json({ errors: ["This file cannot be uploaded"] }, { status: 422 });
    }
    if (answer === "fail") {
      return new Response("down", { status: 500 });
    }
    stored.push({ owner, bytes });
    return Response.json(
      { upload: { id: stored.length, token: `${stored.length}.abc` } },
      { status: 201 },
    );
  };
}

/** A store that never drops a record on its own, so only the record's expiry refuses a late link. */
function keepingStore(): UploadLinkStore {
  const records = new Map<string, string>();
  return {
    async put(key, record) {
      records.set(key, record);
    },
    async take(key) {
      const record = records.get(key);
      records.delete(key);
      return record;
    },
  };
}

function counting(store: UploadLinkStore): UploadLinkStore & { handedOut: number } {
  const counted = {
    handedOut: 0,
    put: store.put,
    async take(key: string) {
      const record = await store.take(key);
      if (record !== undefined) {
        counted.handedOut++;
      }
      return record;
    },
  };
  return counted;
}

test(
  "upload links keep the reference model's answers",
  async () => {
    const reached = reach(STATES);
    await fc.assert(
      fc.asyncProperty(
        fc.record({ ttlSeconds: fc.constantFrom(1, 5, 300), maxBytes: fc.constantFrom(8, 64) }),
        fc.boolean(),
        fc.commands(commands, { maxCommands: 30, size: "+1" }),
        async (config, keeps, steps) => {
          vi.useFakeTimers({ toFake: ["Date"] });
          vi.setSystemTime(START_MS);
          const redmine: FakeRedmine = { stored: [], answer: "ok" };
          const store = counting(keeps ? keepingStore() : memoryUploadLinkStore());
          const issuer = createUploadLinks(
            { ...config, store },
            {
              prefix: PREFIX,
              config: { baseUrl: "http://redmine.test", fetch: fakeRedmine(redmine) },
              timeoutMs: 60_000,
              onError: undefined,
            },
          );
          const real: Real = { issuer, redmine, store, tokens: [] };
          const model: Model = {
            config,
            keeps,
            now: START_MS,
            links: [],
            stored: 0,
            handedOut: 0,
            reached: new Set(),
          };
          try {
            await fc.asyncModelRun(() => ({ model, real }), steps);
          } finally {
            vi.useRealTimers();
          }
          reached.history(model.reached);
        },
      ),
      settings({ runs: 150, because: "each run replays up to 30 link operations" }),
    );
    reached.expectEvery();
  },
  timeout,
);
