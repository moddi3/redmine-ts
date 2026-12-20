import { createHash, randomBytes } from "node:crypto";
import * as fc from "fast-check";
import { expect, test, vi } from "vite-plus/test";
import { z } from "zod";
import { reach, settings, timeout } from "../../../sdk/tests/properties.ts";
import { memoryGrantStore } from "../../src/index.ts";
import { createAuthorizationServer } from "../../src/oauth/server.ts";
import type { AuthorizationServer } from "../../src/oauth/server.ts";
import type { GrantStore } from "../../src/oauth/store.ts";
import { publicPaths } from "../../src/oauth/web.ts";

const PUBLIC_URL = "https://mcp.example.com/mcp";
const PATHS = publicPaths(new URL(PUBLIC_URL));
const REDMINE = "http://redmine.test/";
const CLIENTS = ["https://a.example/client.json", "https://b.example/client.json"] as const;
const PEOPLE = ["alice", "bob"] as const;
const START_MS = Date.UTC(2026, 0, 5, 9);
const SECOND = 1000;
const CODE_LIFE = 60 * SECOND;
const RACE_WINDOW = 30 * SECOND;
const HOUR = 3600 * SECOND;
const SIGN_IN_LIFE = 30 * 24 * HOUR;

const STATES = [
  "code exchanged",
  "code reused at once",
  "code reused late",
  "code expired",
  "other client",
  "wrong verifier",
  "refreshed",
  "refresh reused at once",
  "refresh reused late",
  "refresh after end",
  "key revoked",
  "access expired",
  "ended grant refuses access",
  "opened with the previous secret",
  "refused two secrets on",
  "restart forgets a used code",
  "refresh token reused without a store",
  "sign-in ran out",
  "access cut at the sign-in's end",
] as const;

type Reached = (typeof STATES)[number];
type Who = 0 | 1;

interface SignIn {
  client: Who;
  person: Who;
  consentAt: number;
  ended: boolean;
}

interface Code {
  signIn: number;
  issuedAt: number;
  epoch: number;
  firstUse: number | undefined;
}

interface Refresh {
  signIn: number;
  epoch: number;
  expiresAt: number;
  firstUse: number | undefined;
}

interface Access {
  signIn: number;
  epoch: number;
  expiresAt: number;
}

interface Model {
  readonly store: boolean;
  now: number;
  epoch: number;
  revoked: [boolean, boolean];
  signIns: Array<SignIn>;
  codes: Array<Code>;
  refreshes: Array<Refresh>;
  accesses: Array<Access>;
  lastTried: { what: "code" | "refresh"; index: number } | undefined;
  reached: Set<Reached>;
}

interface Issued {
  code: string;
  verifier: string;
}

interface Real {
  server: AuthorizationServer;
  readonly store: GrantStore | undefined;
  readonly secrets: Array<string>;
  readonly keys: Set<string>;
  readonly codes: Array<Issued>;
  readonly refreshes: Array<string>;
  readonly accesses: Array<string>;
}

type Step = fc.AsyncCommand<Model, Real>;

function step(
  label: string,
  check: (model: Readonly<Model>) => boolean,
  run: (model: Model, real: Real) => Promise<void>,
): Step {
  return { check, run, toString: () => label };
}

const secret = () => randomBytes(32).toString("base64");

function build(real: Pick<Real, "store" | "secrets" | "keys">): AuthorizationServer {
  const current = real.secrets.at(-1)!;
  const previous = real.secrets.at(-2);
  const redmine: typeof fetch = async (input, init) => {
    const key = new Request(input, init).headers.get("x-redmine-api-key") ?? "";
    return real.keys.has(key)
      ? Response.json({ user: { id: 1, login: key, admin: false, firstname: "A", lastname: "B" } })
      : new Response(null, { status: 401 });
  };
  return createAuthorizationServer(
    {
      secret: current,
      ...(previous === undefined ? {} : { previousSecret: previous }),
      apiKeyLogin: true,
      fetchClientMetadata: async (input, init) => {
        const url = new Request(input, init).url;
        return Response.json({
          client_id: url,
          client_name: new URL(url).host,
          redirect_uris: [redirectOf(url)],
        });
      },
      ...(real.store === undefined ? {} : { store: real.store }),
    },
    {
      paths: PATHS,
      baseUrl: REDMINE,
      fetch: redmine,
      version: undefined,
      access: "full",
      onError: undefined,
    },
  );
}

const redirectOf = (client: string) => `https://${new URL(client).host}/callback`;

async function signIn(real: Real, client: Who, person: Who): Promise<Issued | undefined> {
  const verifier = randomBytes(32).toString("base64url");
  const authorize = new URL(PATHS.origin + PATHS.authorize);
  for (const [name, value] of Object.entries({
    response_type: "code",
    client_id: CLIENTS[client],
    redirect_uri: redirectOf(CLIENTS[client]),
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    state: "s",
    resource: PUBLIC_URL,
  })) {
    authorize.searchParams.set(name, value);
  }
  const page = await real.server.serve(new Request(authorize), PATHS.authorize)!;
  expect(page.status, "the consent page opens").toBe(200);
  const cookie = page.headers.getSetCookie()[0]!.split(";")[0]!;
  const consent = /name="consent" value="([^"]+)"/.exec(await page.text())![1]!;
  const decided = await real.server.serve(
    new Request(PATHS.origin + PATHS.authorize, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", cookie },
      body: new URLSearchParams({ consent, decision: "allow", api_key: `${PEOPLE[person]}-key` }),
    }),
    PATHS.authorize,
  )!;
  const location = decided.headers.get("location");
  const code = location === null ? null : new URL(location).searchParams.get("code");
  return code === null ? undefined : { code, verifier };
}

async function token(real: Real, params: Record<string, string>) {
  const response = await real.server.serve(
    new Request(PATHS.origin + PATHS.token, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(params),
    }),
    PATHS.token,
  )!;
  const body = TokenAnswer.parse(await response.json());
  return "error" in body
    ? { ok: false as const, error: body.error }
    : {
        ok: true as const,
        access: body.access_token,
        refresh: body.refresh_token,
        expiresIn: body.expires_in,
      };
}

const TokenAnswer = z.union([
  z.object({ access_token: z.string(), refresh_token: z.string(), expires_in: z.number() }),
  z.object({ error: z.string() }),
]);

const opens = (model: Readonly<Model>, epoch: number) => epoch >= model.epoch - 1;

function signInEnd(model: Readonly<Model>, signIn: SignIn): number {
  return model.store ? Number.POSITIVE_INFINITY : signIn.consentAt + SIGN_IN_LIFE;
}

function checkLifetimeAndRecordTokens(
  model: Model,
  real: Real,
  signInAt: number,
  answer: { access: string; refresh: string; expiresIn: number },
) {
  const signIn = model.signIns[signInAt]!;
  const left = signInEnd(model, signIn) - model.now;
  if (left < HOUR) {
    model.reached.add("access cut at the sign-in's end");
  }
  expect(
    answer.expiresIn * SECOND,
    "an access token lasts at most an hour, and never past its sign-in",
  ).toBeLessThanOrEqual(Math.min(HOUR, left));
  expect(answer.expiresIn, "an access token lasts a while").toBeGreaterThan(0);
  model.accesses.push({
    signIn: signInAt,
    epoch: model.epoch,
    expiresAt: model.now + answer.expiresIn * SECOND,
  });
  model.refreshes.push({
    signIn: signInAt,
    epoch: model.epoch,
    expiresAt: Math.min(model.now + SIGN_IN_LIFE, signInEnd(model, signIn)),
    firstUse: undefined,
  });
  real.accesses.push(answer.access);
  real.refreshes.push(answer.refresh);
}

function lateReuseEndsSignIn(
  model: Model,
  firstUse: number,
  signIn: SignIn,
  what: "code" | "refresh",
): void {
  const late = model.now >= firstUse + RACE_WINDOW;
  model.reached.add(`${what} reused ${late ? "late" : "at once"}`);
  if (late && model.store) {
    signIn.ended = true;
  }
}

function sealedTooOld(model: Model, epoch: number): boolean {
  if (!opens(model, epoch)) {
    model.reached.add("refused two secrets on");
    return true;
  }
  if (epoch < model.epoch) {
    model.reached.add("opened with the previous secret");
  }
  return false;
}

type ReturnsToUsedToken = "newest" | "last used" | number;

const pickReturningToUsedToken: fc.Arbitrary<ReturnsToUsedToken> = fc.oneof(
  fc.constantFrom<ReturnsToUsedToken>("newest", "last used"),
  fc.nat({ max: 1000 }),
);

function choose(list: ReadonlyArray<Code | Refresh | Access>, at: ReturnsToUsedToken): number {
  if (typeof at === "number") {
    return at % list.length;
  }
  const used =
    at === "last used"
      ? list.findLastIndex((item) => "firstUse" in item && item.firstUse !== undefined)
      : -1;
  return used === -1 ? list.length - 1 : used;
}

const who = fc.constantFrom<Who>(0, 1);

async function exchangeWith(
  model: Model,
  real: Real,
  {
    at,
    client,
    right,
    redirect,
  }: { at: ReturnsToUsedToken; client: "own" | "other"; right: boolean; redirect: boolean },
): Promise<void> {
  const index = choose(model.codes, at);
  model.lastTried = { what: "code", index };
  const code = model.codes[index]!;
  const signIn = model.signIns[code.signIn]!;
  const caller: Who = client === "own" ? signIn.client : signIn.client === 0 ? 1 : 0;
  const answer = await token(real, {
    grant_type: "authorization_code",
    code: real.codes[index]!.code,
    client_id: CLIENTS[caller],
    ...(redirect ? { redirect_uri: redirectOf(CLIENTS[caller]) } : {}),
    code_verifier: right ? real.codes[index]!.verifier : randomBytes(32).toString("base64url"),
  });
  let expected: "ok" | "invalid_grant";
  if (sealedTooOld(model, code.epoch)) {
    expected = "invalid_grant";
  } else if (model.now >= code.issuedAt + CODE_LIFE) {
    model.reached.add("code expired");
    expected = "invalid_grant";
  } else if (client === "other") {
    model.reached.add("other client");
    expected = "invalid_grant";
  } else if (!right) {
    model.reached.add("wrong verifier");
    expected = "invalid_grant";
  } else if (code.firstUse !== undefined) {
    lateReuseEndsSignIn(model, code.firstUse, signIn, "code");
    expected = "invalid_grant";
  } else {
    code.firstUse = model.now;
    model.reached.add("code exchanged");
    expected = "ok";
  }
  expect(
    answer.ok ? "ok" : answer.error,
    "a code works once, for its own client, before it expires",
  ).toBe(expected);
  if (answer.ok) {
    checkLifetimeAndRecordTokens(model, real, code.signIn, answer);
  }
}

const signInStep = fc
  .record({ client: who, person: who, exchangeNow: fc.constantFrom(true, true, false) })
  .map(({ client, person, exchangeNow }) =>
    step(
      `${PEOPLE[person]} signs in through client ${client}${exchangeNow ? " and exchanges the code" : ""}`,
      () => true,
      async (model, real) => {
        const issued = await signIn(real, client, person);
        const owed = !model.revoked[person];
        expect(
          issued === undefined ? "refused" : "code",
          "a sign-in with a key Redmine accepts gives a code",
        ).toBe(owed ? "code" : "refused");
        if (issued === undefined) {
          return;
        }
        model.signIns.push({ client, person, consentAt: model.now, ended: false });
        model.codes.push({
          signIn: model.signIns.length - 1,
          issuedAt: model.now,
          epoch: model.epoch,
          firstUse: undefined,
        });
        real.codes.push(issued);
        if (exchangeNow) {
          await exchangeWith(model, real, {
            at: "newest",
            client: "own",
            right: true,
            redirect: true,
          });
        }
      },
    ),
  );

const exchange = fc
  .record({
    at: pickReturningToUsedToken,
    client: fc.constantFrom<"own" | "other">("own", "own", "own", "other"),
    right: fc.constantFrom(true, true, true, false),
    redirect: fc.boolean(),
  })
  .map(({ at, client, right, redirect }) =>
    step(
      `exchange code ${at}${client === "other" ? " as the other client" : ""}${right ? "" : " with a wrong verifier"}${redirect ? "" : " without redirect_uri"}`,
      (model) => model.codes.length > 0,
      (model, real) => exchangeWith(model, real, { at, client, right, redirect }),
    ),
  );

async function refreshWith(
  model: Model,
  real: Real,
  { at, client }: { at: ReturnsToUsedToken; client: "own" | "other" },
): Promise<void> {
  const index = choose(model.refreshes, at);
  model.lastTried = { what: "refresh", index };
  const old = model.refreshes[index]!;
  const signIn = model.signIns[old.signIn]!;
  const caller: Who = client === "own" ? signIn.client : signIn.client === 0 ? 1 : 0;
  const answer = await token(real, {
    grant_type: "refresh_token",
    refresh_token: real.refreshes[index]!,
    client_id: CLIENTS[caller],
  });
  let expected: "ok" | "invalid_grant";
  if (sealedTooOld(model, old.epoch)) {
    expected = "invalid_grant";
  } else if (model.now >= old.expiresAt) {
    model.reached.add("sign-in ran out");
    expected = "invalid_grant";
  } else if (client === "other") {
    model.reached.add("other client");
    expected = "invalid_grant";
  } else if (model.store && signIn.ended) {
    model.reached.add("refresh after end");
    expected = "invalid_grant";
  } else if (model.store && old.firstUse !== undefined) {
    lateReuseEndsSignIn(model, old.firstUse, signIn, "refresh");
    expected = "invalid_grant";
  } else if (model.revoked[signIn.person]) {
    model.reached.add("key revoked");
    expected = "invalid_grant";
  } else {
    if (!model.store && old.firstUse !== undefined) {
      model.reached.add("refresh token reused without a store");
    }
    old.firstUse = model.now;
    model.reached.add("refreshed");
    expected = "ok";
  }
  expect(
    answer.ok ? "ok" : answer.error,
    "a refresh token works once and its successor works; an ended or revoked grant refuses",
  ).toBe(expected);
  if (answer.ok) {
    checkLifetimeAndRecordTokens(model, real, old.signIn, answer);
  }
}

const refresh = fc
  .record({
    at: pickReturningToUsedToken,
    client: fc.constantFrom<"own" | "other">("own", "own", "own", "other"),
  })
  .map(({ at, client }) =>
    step(
      `refresh with token ${at}${client === "other" ? " as the other client" : ""}`,
      (model) => model.refreshes.length > 0,
      (model, real) => refreshWith(model, real, { at, client }),
    ),
  );

const replay = fc.constantFrom(1, 30, 31).map((after) =>
  step(
    `the last code or refresh token sent comes back after ${after} s, and the client checks its access token`,
    (model) => model.lastTried !== undefined,
    async (model, real) => {
      model.now += after * SECOND;
      vi.setSystemTime(model.now);
      const { what, index } = model.lastTried!;
      await (what === "code"
        ? exchangeWith(model, real, { at: index, client: "own", right: true, redirect: true })
        : refreshWith(model, real, { at: index, client: "own" }));
      const signIn = (what === "code" ? model.codes : model.refreshes)[index]!.signIn;
      const newest = model.accesses.findLastIndex((access) => access.signIn === signIn);
      if (newest !== -1) {
        await verifyAt(model, real, newest);
      }
    },
  ),
);

async function verifyAt(model: Model, real: Real, index: number): Promise<void> {
  const access = model.accesses[index]!;
  const signIn = model.signIns[access.signIn]!;
  const opened = (await real.server.verifier.verify(real.accesses[index]!)) !== undefined;
  let expected = true;
  if (sealedTooOld(model, access.epoch)) {
    expected = false;
  } else if (model.now >= access.expiresAt) {
    model.reached.add("access expired");
    expected = false;
  } else if (model.store && signIn.ended) {
    model.reached.add("ended grant refuses access");
    expected = false;
  }
  expect(opened, "an access token opens until it expires or its grant ends").toBe(expected);
}

const verify = pickReturningToUsedToken.map((at) =>
  step(
    `verify access token ${at}`,
    (model) => model.accesses.length > 0,
    (model, real) => verifyAt(model, real, choose(model.accesses, at)),
  ),
);

const revoke = who.map((person) =>
  step(
    `Redmine stops accepting ${PEOPLE[person]}'s key`,
    (model) => !model.revoked[person],
    async (model, real) => {
      model.revoked[person] = true;
      real.keys.delete(`${PEOPLE[person]}-key`);
    },
  ),
);

const rotate = fc.constant(
  step(
    "restart with a new secret, keeping the old one as previous",
    (model) => model.epoch < 3,
    async (model, real) => {
      model.epoch++;
      if (!model.store) {
        for (const code of model.codes) {
          if (code.firstUse !== undefined && model.now < code.issuedAt + CODE_LIFE) {
            model.reached.add("restart forgets a used code");
          }
          code.firstUse = undefined;
        }
      }
      real.secrets.push(secret());
      real.server = build(real);
    },
  ),
);

const ADVANCES: ReadonlyArray<readonly [string, number]> = [
  ["1 s", 1],
  ["29 s", 29],
  ["30 s", 30],
  ["31 s", 31],
  ["60 s", 60],
  ["59 min", 3540],
  ["1 h", 3600],
  ["30 d", 30 * 24 * 3600],
];

const advance = fc.constantFrom(...ADVANCES).map(([label, seconds]) =>
  step(
    `advance ${label}`,
    () => true,
    async (model) => {
      model.now += seconds * SECOND;
      vi.setSystemTime(model.now);
    },
  ),
);

const toSignInEnd = fc
  .record({ offset: fc.constantFrom(-1800, -1, 1), refreshNow: fc.constantFrom(true, true, false) })
  .map(({ offset, refreshNow }) =>
    step(
      `move the clock to ${Math.abs(offset)} s ${offset < 0 ? "before" : "after"} the end of the newest refresh token's sign-in${refreshNow ? " and refresh with it" : ""}`,
      (model) => !model.store && model.refreshes.length > 0,
      async (model, real) => {
        const signIn = model.signIns[model.refreshes.at(-1)!.signIn]!;
        model.now = Math.max(model.now, signInEnd(model, signIn) + offset * SECOND);
        vi.setSystemTime(model.now);
        if (refreshNow) {
          await refreshWith(model, real, { at: "newest", client: "own" });
        }
      },
    ),
  );

const commands = [
  signInStep,
  exchange,
  exchange,
  refresh,
  refresh,
  replay,
  verify,
  verify,
  revoke,
  rotate,
  advance,
  toSignInEnd,
];

test(
  "the authorization server keeps the reference model's grants",
  async () => {
    const reached = reach(STATES);
    await fc.assert(
      fc.asyncProperty(
        fc.boolean(),
        fc.commands(commands, { maxCommands: 40, size: "max" }),
        async (withStore, steps) => {
          vi.useFakeTimers({ toFake: ["Date"] });
          vi.setSystemTime(START_MS);
          const store = withStore ? memoryGrantStore() : undefined;
          const base = {
            store,
            secrets: [secret()],
            keys: new Set(PEOPLE.map((person) => `${person}-key`)),
          };
          const real: Real = {
            ...base,
            server: build(base),
            codes: [],
            refreshes: [],
            accesses: [],
          };
          const model: Model = {
            store: withStore,
            now: START_MS,
            epoch: 0,
            revoked: [false, false],
            signIns: [],
            codes: [],
            refreshes: [],
            accesses: [],
            lastTried: undefined,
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
      settings({ runs: 200, because: "each run signs in and trades tokens up to 40 times" }),
    );
    reached.expectEvery();
  },
  timeout,
);
