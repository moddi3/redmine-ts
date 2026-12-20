import * as fc from "fast-check";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { reach, settings } from "../../../sdk/tests/properties.ts";
import { createUploadLinks } from "../../src/upload-links.ts";
import type { UploadLinkIssuer } from "../../src/upload-links.ts";

/*
 * A reference model of one-time upload links, written from "Upload links" in docs/mcp/http-server.md
 * and docs/mcp/security.md, checked against createUploadLinks with its memory store.
 */

const CAP = 100;
const START_MS = Date.UTC(2026, 0, 5, 9);
const PREFIX = "https://mcp.example.com/mcp/uploads/";
const PEOPLE = ["alice", "bob"] as const;

type Who = 0 | 1;
type Presented = "none" | "owner" | "other";
type Declared = "honest" | "none" | "understated";
type RedmineAnswer = "ok" | "refuse" | "fail";

interface Config {
  ttlSeconds: number;
  maxBytes: number;
}

interface ModelLink {
  owner: Who;
  expiresAt: number;
  used: boolean;
}

const STATES = [
  "uploaded",
  "reused",
  "expired",
  "other credential",
  "too large by header",
  "too large by stream",
  "exact limit",
  "Redmine refused",
  "Redmine failed",
  "cap refused",
  "cap freed",
  "race",
  "wrong method",
  "forged",
] as const;

type Reached = (typeof STATES)[number];

interface Model {
  readonly config: Config;
  now: number;
  links: Array<ModelLink>;
  stored: number;
  reached: Set<Reached>;
}

interface Real {
  readonly issuer: UploadLinkIssuer;
  readonly redmine: FakeRedmine;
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

function waiting(model: Model, owner: Who): number {
  return model.links.filter(
    (link) => link.owner === owner && !link.used && link.expiresAt > model.now,
  ).length;
}

/** What the reference expects of one POST through a link, and what it leaves behind. */
function expectUpload(
  model: Model,
  link: ModelLink | undefined,
  { presented, size, declared, answer }: UploadShape,
): number {
  if (link === undefined || link.used) {
    if (link !== undefined) {
      model.reached.add("reused");
    }
    return 404;
  }
  link.used = true;
  if (link.expiresAt <= model.now) {
    model.reached.add("expired");
    return 404;
  }
  if (presented === "other") {
    model.reached.add("other credential");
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

function post(real: Real, token: string, owner: Who, shape: UploadShape): Promise<Response> {
  const headers = new Headers();
  if (shape.presented !== "none") {
    const who = shape.presented === "owner" ? owner : 1 - owner;
    headers.set("x-redmine-api-key", `${PEOPLE[who]}-key`);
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
}

const pick = fc.nat({ max: 1000 });

const SIZES = ["1 byte", "max - 1", "max", "max + 1", "3 × max"] as const;

const sizeFor = (config: Config, choice: number) =>
  [1, config.maxBytes - 1, config.maxBytes, config.maxBytes + 1, config.maxBytes * 3][choice]!;

const create = fc
  .record({ who: fc.constantFrom<Who>(0, 1), count: fc.constantFrom(1, 20, 60) })
  .map(({ who, count }) =>
    step(
      `create ${count} for ${PEOPLE[who]}`,
      () => true,
      async (model, real) => {
        const fits = waiting(model, who) + count <= CAP;
        const everMine = model.links.filter((link) => link.owner === who).length;
        let made: number | "refused";
        try {
          const links = await real.issuer
            .forCaller({ apiKey: `${PEOPLE[who]}-key` }, `${PEOPLE[who]}-key`)
            .create(Array.from({ length: count }, (_, at) => ({ filename: `f${at}.png` })));
          real.tokens.push(...links.map((link) => link.url.slice(PREFIX.length)));
          made = links.length;
        } catch {
          // A refused create is the observation itself; the reference says whether it was owed.
          made = "refused";
        }
        if (fits) {
          for (let at = 0; at < count; at++) {
            model.links.push({
              owner: who,
              expiresAt: model.now + model.config.ttlSeconds * 1000,
              used: false,
            });
          }
          if (everMine + count > CAP) {
            model.reached.add("cap freed");
          }
        } else {
          model.reached.add("cap refused");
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
    presented: fc.constantFrom<Presented>("none", "owner", "owner", "other"),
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
        const response = await post(real, real.tokens[index]!, link.owner, shape);
        const expected = expectUpload(model, link, shape);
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
          presented: "owner",
          size: 1,
          declared: "honest",
          answer: "ok",
        };
        const statuses = await Promise.all([
          post(real, real.tokens[index]!, link.owner, shape),
          post(real, real.tokens[index]!, link.owner, shape),
        ]);
        const first = expectUpload(model, link, shape);
        const second = expectUpload(model, link, shape);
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
        const response = await post(real, token, 0, {
          presented: "none",
          size: 1,
          declared: "honest",
          answer: "ok",
        });
        model.reached.add("forged");
        compare(
          model,
          real,
          "an unknown link refuses",
          response.status,
          expectUpload(model, undefined, {
            presented: "none",
            size: 1,
            declared: "honest",
            answer: "ok",
          }),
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

afterEach(() => {
  vi.useRealTimers();
});

test("upload links keep the reference model's answers", async () => {
  const reached = reach(STATES);
  await fc.assert(
    fc.asyncProperty(
      fc.record({ ttlSeconds: fc.constantFrom(1, 5, 300), maxBytes: fc.constantFrom(8, 64) }),
      fc.commands(commands, { maxCommands: 30, size: "+1" }),
      async (config, steps) => {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(START_MS);
        const redmine: FakeRedmine = { stored: [], answer: "ok" };
        const issuer = createUploadLinks(config, {
          prefix: PREFIX,
          config: { baseUrl: "http://redmine.test", fetch: fakeRedmine(redmine) },
          timeoutMs: 60_000,
          onError: undefined,
        });
        const real: Real = { issuer, redmine, tokens: [] };
        const model: Model = { config, now: START_MS, links: [], stored: 0, reached: new Set() };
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
});
