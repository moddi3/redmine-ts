import { createServer } from "node:http";
import { inspect } from "node:util";
import { runInNewContext } from "node:vm";
import { RedmineError } from "@redmine-ts/sdk";
import type { Auth } from "@redmine-ts/sdk";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { connect } from "../connect.ts";
import { asInput, portOf } from "../../../toolkit/tests/input.ts";
import { parseCli } from "../../src/config.ts";
import { forLog, redactor } from "../../../toolkit/src/api-keys.ts";
import { createRedmineMcpHandler } from "../../src/index.ts";
import type { BearerGrant, BearerVerifier } from "../../src/index.ts";
import { stdioServer } from "../../src/stdio.ts";

const MARKER = "SYNTHETIC-KEY-0123456789abcdef0123";
const HIDDEN = "[hidden by @redmine-ts/toolkit]";
const OTHER_KEY = "SYNTHETIC-OTHER-KEY-0123456789abcdef";

interface Echoed {
  status: number;
  type: string;
  body: string;
  headers?: Record<string, string>;
}
type Echoer = (credential: string) => Echoed;

const ECHOES = {
  "a 422 that names it": (credential: string) => ({
    status: 422,
    type: "application/json",
    body: JSON.stringify({ errors: [`Key ${credential} is invalid`] }),
  }),
  "a 500 with it in plain text": (credential: string) => ({
    status: 500,
    type: "text/plain",
    body: `upstream refused X-Redmine-API-Key: ${credential}`,
  }),
  "a 502 with it in a JSON string": (credential: string) => ({
    status: 502,
    type: "application/json",
    body: JSON.stringify({ message: `bad credential ${credential}` }),
  }),
  "a 200 whose Content-Type carries it": (credential: string) => ({
    status: 200,
    type: `text/html; k=${credential}`,
    body: "<html></html>",
  }),
  "the X-Request-Id of a 500": (credential: string) => ({
    status: 500,
    type: "text/plain",
    body: "upstream failed",
    headers: { "x-request-id": credential },
  }),
  "the X-Request-Id of a 422": (credential: string) => ({
    status: 422,
    type: "application/json",
    body: JSON.stringify({ errors: ["Login is invalid"] }),
    headers: { "x-request-id": credential },
  }),
  "a 500 with it as a JSON property name": (credential: string) => ({
    status: 500,
    type: "application/json",
    body: JSON.stringify({ [credential]: "value" }),
  }),
  "a 422 with it as a property name and its value": (credential: string) => ({
    status: 422,
    type: "application/json",
    body: JSON.stringify({ errors: [{ [credential]: credential }] }),
  }),
} satisfies Record<string, Echoer>;
type Echo = keyof typeof ECHOES;
const isEcho = (name: string): name is Echo => Object.hasOwn(ECHOES, name);
const echoes = Object.keys(ECHOES).filter(isEcho);

let echo: Echo = "a 422 that names it";

function credentialOf(headers: Headers): string {
  const key = headers.get("x-redmine-api-key");
  if (key !== null) {
    return key;
  }
  const [scheme, value = ""] = (headers.get("authorization") ?? "").split(" ");
  return scheme === "Basic" ? atob(value).split(":")[1]! : value;
}

const redmine = createServer((request, response) => {
  const headers = new Headers(
    Object.entries(request.headers).flatMap(([name, value]): Array<[string, string]> =>
      typeof value === "string" ? [[name, value]] : [],
    ),
  );
  const reply: Echoer = ECHOES[echo];
  const { status, type, body, headers: extra } = reply(credentialOf(headers));
  response.writeHead(status, { "content-type": type, ...extra }).end(body);
});
let baseUrl: string;

beforeAll(async () => {
  await new Promise<void>((done) => {
    redmine.listen(0, "127.0.0.1", done);
  });
  baseUrl = `http://127.0.0.1:${portOf(redmine)}`;
});
afterAll(() => redmine.close());
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const shown = (errors: ReadonlyArray<unknown>) =>
  errors.map((error) => inspect(error, { depth: 10 })).join("\n");

async function consoleDuring(run: () => Promise<void>): Promise<string> {
  const lines: Array<string> = [];
  for (const method of ["error", "warn", "log", "info", "debug"] as const) {
    vi.spyOn(console, method).mockImplementation((...args: Array<unknown>) => {
      lines.push(args.map((arg) => (typeof arg === "string" ? arg : inspect(arg))).join(" "));
    });
  }
  await run();
  return lines.join("\n");
}

const toolsList = (headers: Record<string, string>, url = "http://localhost/mcp") =>
  new Request(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-11-25",
      ...headers,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
  });

const toolCall = (headers: Record<string, string>) =>
  new Request("http://localhost/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-11-25",
      ...headers,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "issue_statuses_list", arguments: {} },
    }),
  });

describe.each(echoes)("when Redmine repeats the credential in %s", (name) => {
  it("the HTTP handler hides an X-Redmine-API-Key in what it gives onError for the key check", async () => {
    echo = name;
    const errors: Array<Error> = [];
    const handle = createRedmineMcpHandler({ baseUrl, onError: (error) => errors.push(error) });
    await handle(toolsList({ "x-redmine-api-key": MARKER }));
    expect(errors).toHaveLength(1);
    expect(shown(errors)).toContain(HIDDEN);
    expect(shown(errors)).not.toContain(MARKER);
  });

  it("the stdio server hides REDMINE_API_KEY in what it gives onError for the key check", async () => {
    echo = name;
    const errors: Array<Error> = [];
    const command = parseCli([], { REDMINE_URL: baseUrl, REDMINE_API_KEY: MARKER });
    if (command.kind !== "serve") {
      throw new Error(`expected serve, got ${command.kind}`);
    }
    await stdioServer(command, (error) => errors.push(error))();
    expect(errors).toHaveLength(1);
    expect(shown(errors)).toContain(HIDDEN);
    expect(shown(errors)).not.toContain(MARKER);
  });

  it.each<[string, BearerGrant["credential"]]>([
    ["a Redmine OAuth token", { bearer: MARKER }],
    ["an API key from API key sign-in", { apiKey: MARKER }],
  ])(
    "the HTTP handler gives onError nothing of %s behind a bearer token",
    async (_, credential) => {
      echo = name;
      const errors: Array<Error> = [];
      const verifier: BearerVerifier = {
        issuer: "https://auth.example.com",
        verify: async () => ({
          credential,
          scopes: ["redmine:read"],
          resource: "http://localhost/mcp",
          expiresAt: Math.floor(Date.now() / 1000) + 3600,
          clientId: "client",
        }),
      };
      const handle = createRedmineMcpHandler({
        baseUrl,
        publicUrl: "http://localhost/mcp",
        verifier,
        onError: (error) => errors.push(error),
      });
      const logged = await consoleDuring(async () => {
        const response = await handle(toolCall({ authorization: "Bearer client-token" }));
        expect(await response.text()).not.toContain(MARKER);
      });
      expect(shown(errors)).not.toContain(MARKER);
      expect(logged).not.toContain(MARKER);
    },
  );
});

describe("the CLI's stderr", () => {
  async function cli(
    argv: Array<string>,
    env: Record<string, string>,
    drive: (lines: Array<string>) => Promise<void>,
  ) {
    const lines: Array<string> = [];
    vi.spyOn(console, "error").mockImplementation((line: unknown) => void lines.push(String(line)));
    for (const [name, value] of Object.entries(env)) {
      vi.stubEnv(name, value);
    }
    vi.stubEnv("REDMINE_API_KEY", env.REDMINE_API_KEY ?? "");
    const argvBefore = process.argv;
    const runnerListeners = new Set(process.listeners("SIGTERM"));
    process.argv = [process.execPath, "redmine-mcp", ...argv];
    try {
      vi.resetModules();
      await import("../../src/cli.ts");
      await drive(lines);
    } finally {
      process.argv = argvBefore;
      for (const stop of process.listeners("SIGTERM")) {
        if (!runnerListeners.has(stop)) {
          stop("SIGTERM");
        }
      }
    }
    return lines.join("\n");
  }

  async function until<T>(read: () => T | undefined): Promise<T> {
    for (let tries = 0; tries < 200; tries++) {
      const value = read();
      if (value !== undefined) {
        return value;
      }
      await new Promise((resolve) => {
        setTimeout(resolve, 10);
      });
    }
    throw new Error("timed out");
  }

  it.each(echoes)(
    "with --http, hides the key of a request when Redmine repeats it in %s",
    async (name) => {
      echo = name;
      const stderr = await cli(
        ["--http", "--port", "0"],
        { REDMINE_URL: baseUrl },
        async (lines) => {
          const url = await until(() =>
            lines.map((line) => /serving MCP at (\S+)/.exec(line)?.[1]).find(Boolean),
          );
          await fetch(toolsList({ "x-redmine-api-key": MARKER }, url));
          await until(() => lines[1]);
        },
      );
      expect(stderr).toMatch(/^redmine-mcp: (Redmine (rejected|answered)|Unexpected response)/m);
      expect(stderr).not.toContain(MARKER);
    },
  );

  it("over stdio, hides REDMINE_API_KEY when Redmine repeats it in a 422", async () => {
    echo = "a 422 that names it";
    const stderr = await cli(
      [],
      { REDMINE_URL: baseUrl, REDMINE_API_KEY: MARKER },
      async (lines) => void (await until(() => lines[0])),
    );
    expect(stderr).toBe(
      `redmine-mcp: Redmine rejected the request on getCurrentUser: Key ${HIDDEN} is invalid`,
    );
  });

  it.each(echoes)(
    "over stdio, hides REDMINE_API_KEY when Redmine repeats it in %s",
    async (name) => {
      echo = name;
      const stderr = await cli(
        [],
        { REDMINE_URL: baseUrl, REDMINE_API_KEY: MARKER },
        async (lines) => void (await until(() => lines[0])),
      );
      expect(stderr).toMatch(/^redmine-mcp: (Redmine (rejected|answered)|Unexpected response)/);
      expect(stderr).not.toContain(MARKER);
    },
  );

  it("over stdio, hides REDMINE_API_KEY with --dangerously-reveal-api-keys too", async () => {
    echo = "a 422 that names it";
    const stderr = await cli(
      ["--dangerously-reveal-api-keys"],
      { REDMINE_URL: baseUrl, REDMINE_API_KEY: MARKER },
      async (lines) => void (await until(() => lines[0])),
    );
    expect(stderr).toBe(
      `redmine-mcp: Redmine rejected the request on getCurrentUser: Key ${HIDDEN} is invalid`,
    );
  });

  it.each([
    ["a line break", "\n"],
    ["a carriage return and a line break", "\r\n"],
  ])("refuses a REDMINE_API_KEY with %s inside, and prints none of it", async (_, inside) => {
    const key = `${MARKER.slice(0, 17)}${inside}${MARKER.slice(17)}`;
    try {
      const stderr = await cli(
        [],
        { REDMINE_URL: baseUrl, REDMINE_API_KEY: key },
        async (lines) => void (await until(() => lines[0])),
      );
      expect(stderr).toMatch(/^redmine-mcp: REDMINE_API_KEY /);
      expect(stderr).not.toContain(MARKER.slice(0, 17));
      expect(stderr).not.toContain(MARKER.slice(17));
      expect(process.exitCode).toBe(2);
    } finally {
      process.exitCode = undefined;
    }
  });
});

it.each(["\n", "\r\n", "\0", "\u007f"])(
  "parseCli refuses a REDMINE_API_KEY with %j inside, and names none of it",
  (inside) => {
    const key = `${MARKER.slice(0, 17)}${inside}${MARKER.slice(17)}`;
    const command = parseCli([], { REDMINE_URL: baseUrl, REDMINE_API_KEY: key });
    expect(command).toEqual({
      kind: "error",
      message:
        "REDMINE_API_KEY holds a control character, such as a line break, which no API key has",
    });
  },
);

describe("an error that the embedder's fetch throws", () => {
  it("reaches onError with the key hidden in its message, stack and causes", async () => {
    const errors: Array<Error> = [];
    const leaky: typeof fetch = async (_, init) => {
      const key = new Headers(init?.headers).get("x-redmine-api-key");
      const inner = Object.assign(new Error(`socket for ${key} closed`), { key });
      throw new AggregateError([inner], `proxy refused ${key}`, { cause: inner });
    };
    const handle = createRedmineMcpHandler({
      baseUrl,
      fetch: leaky,
      onError: (error) => errors.push(error),
    });
    await handle(toolsList({ "x-redmine-api-key": MARKER }));
    expect(errors).toHaveLength(1);
    expect(shown(errors)).toContain(HIDDEN);
    expect(shown(errors)).not.toContain(MARKER);
  });
});

describe("an error that the embedder's fetch throws in the key check", () => {
  async function keyCheckErrors(leaky: typeof fetch) {
    const errors: Array<Error> = [];
    const handle = createRedmineMcpHandler({
      baseUrl,
      fetch: leaky,
      onError: (error) => errors.push(error),
    });
    await handle(toolsList({ "x-redmine-api-key": MARKER }));
    expect(errors).toHaveLength(1);
    return errors;
  }
  const keyOf = (init: RequestInit | undefined) =>
    new Headers(init?.headers).get("x-redmine-api-key");

  it("gives onError a cause that reads as the DOMException it copies", async () => {
    const [error] = await keyCheckErrors(async () => {
      throw new DOMException("The operation timed out.", "TimeoutError");
    });
    expect(String(error!.cause)).toBe("TimeoutError: The operation timed out.");
  });

  it("reaches onError when an own field of the error reaches the error again", async () => {
    const errors = await keyCheckErrors(async (_, init) => {
      const error = new Error(`socket for ${keyOf(init)} closed`);
      throw Object.assign(error, { request: { error, key: keyOf(init) } });
    });
    expect(shown(errors)).toContain("[Circular");
    expect(shown(errors)).not.toContain(MARKER);
  });

  it("hides the key in the op of a RedmineError", async () => {
    const [error] = await keyCheckErrors(async (_, init) => {
      throw new RedmineError({ kind: "network", message: "refused" }, { op: `GET ${keyOf(init)}` });
    });
    expect(RedmineError.is(error, "network")).toBe(true);
    expect(error).toMatchObject({ op: `GET ${HIDDEN}` });
    expect(error!.message).toBe(`Network error on GET ${HIDDEN}: refused`);
  });

  it("keeps the message the thrower gave a RedmineError, with the key hidden", async () => {
    const [error] = await keyCheckErrors(async (_, init) => {
      const thrown = new RedmineError({ kind: "network", message: "refused" });
      thrown.message = `proxy for ${keyOf(init)} refused`;
      throw thrown;
    });
    expect(error!.message).toBe(`proxy for ${HIDDEN} refused`);
  });

  it("hides the key in property names and every api_key value, as tool results do", async () => {
    const errors = await keyCheckErrors(async (_, init) => {
      const key = keyOf(init) ?? "";
      throw Object.assign(new Error("store error"), {
        [key]: "cached",
        cause: { [key]: "inner", api_key: "other-key" },
      });
    });
    expect(shown(errors)).not.toContain(MARKER);
    expect(shown(errors)).not.toContain("other-key");
    expect(errors[0]!.cause).toMatchObject({
      [HIDDEN]: "cached",
      cause: { [HIDDEN]: "inner", api_key: HIDDEN },
    });
  });

  it("hides another user's api_key in a response that fails the check", async () => {
    const errors = await keyCheckErrors(async () =>
      Response.json({ user: { login: "other", api_key: OTHER_KEY } }, { status: 500 }),
    );
    expect(shown(errors)).toContain(HIDDEN);
    expect(shown(errors)).not.toContain(OTHER_KEY);
  });
});

describe("an error that the embedder's verifier throws", () => {
  it("reaches onError with the bearer token it was checking hidden", async () => {
    const errors: Array<Error> = [];
    const handle = createRedmineMcpHandler({
      baseUrl,
      publicUrl: "http://localhost/mcp",
      verifier: {
        issuer: "https://auth.example.com",
        verify: async (token) => {
          throw new Error(`no grant store for ${token}`, { cause: { token } });
        },
      },
      onError: (error) => errors.push(error),
    });
    const response = await handle(toolCall({ authorization: `Bearer ${MARKER}` }));
    expect(response.status).toBe(503);
    expect(errors).toHaveLength(1);
    expect(shown(errors)).toContain(HIDDEN);
    expect(shown(errors)).not.toContain(MARKER);
  });
});

describe("an error that the embedder's verifier throws, read as the log reads it", () => {
  async function verifierFailure(thrown: () => Error) {
    const lines: Array<string> = [];
    const handle = createRedmineMcpHandler({
      baseUrl,
      publicUrl: "http://localhost/mcp",
      verifier: {
        issuer: "https://auth.example.com",
        verify: async () => {
          throw thrown();
        },
      },
      onError: (error) => void lines.push(`mcp: ${error}`, inspect(error)),
    });
    const response = await handle(toolCall({ authorization: `Bearer ${MARKER}` }));
    expect(response.status).toBe(503);
    expect(lines).toHaveLength(2);
    return lines;
  }

  it("answers 503 and logs a DOMException by its name", async () => {
    const [line] = await verifierFailure(
      () => new DOMException("The operation timed out.", "TimeoutError"),
    );
    expect(line).toBe("mcp: TimeoutError: The operation timed out.");
  });

  it("answers 503 and logs an error that is its own cause", async () => {
    const lines = await verifierFailure(() => {
      const error = new Error(`no grant for ${MARKER}`);
      error.cause = error;
      return error;
    });
    expect(lines[0]).toBe(`mcp: Error: no grant for ${HIDDEN}`);
    expect(lines.join("\n")).not.toContain(MARKER);
  });
});

describe("an error thrown while the server answers a client signed in over OAuth", () => {
  it("reaches onError with the client's bearer token and the Redmine credential hidden", async () => {
    const errors: Array<Error> = [];
    const handle = createRedmineMcpHandler({
      baseUrl,
      publicUrl: "http://localhost/mcp",
      verifier: {
        issuer: "https://auth.example.com",
        verify: async () => ({
          credential: { apiKey: OTHER_KEY },
          scopes: ["redmine:read"],
          resource: "http://localhost/mcp",
          expiresAt: Math.floor(Date.now() / 1000) + 3600,
          clientId: "client",
        }),
      },
      onError: (error) => errors.push(error),
    });
    const request = Object.defineProperty(
      toolCall({ authorization: `Bearer ${MARKER}` }),
      "method",
      {
        get() {
          throw new Error(`cannot read the request of ${MARKER} for ${OTHER_KEY}`);
        },
      },
    );
    const response = await handle(request);
    expect(response.status).toBe(500);
    expect(errors.map((error) => error.message)).toEqual([
      `cannot read the request of ${HIDDEN} for ${HIDDEN}`,
    ]);
  });
});

class StoreError extends Error {}

const proxiedStoreError = () =>
  new Proxy(new StoreError(`store failed for ${MARKER}`), {
    ownKeys() {
      throw new Error(`no keys for ${MARKER}`);
    },
  });

const ERRORS_TO_COPY = {
  "a cause chain of 10,000 errors": {
    make: () => {
      let error = new Error(`root for ${MARKER}`);
      for (let level = 0; level < 10_000; level++) {
        error = new Error(`level ${level} for ${MARKER}`, { cause: error });
      }
      return error;
    },
    shows: "[left out: errors nested more than 4 deep]",
  },
  "a field nested 10,000 objects deep": {
    make: () => {
      const levels = 10_000;
      const nested = JSON.parse(
        `${'{"nested":'.repeat(levels)}{"key":"${MARKER}"}${"}".repeat(levels)}`,
      );
      return Object.assign(new Error("deep"), { nested });
    },
    shows: "[left out: fields nested more than 4 deep]",
  },
  "an array of 50,000 small objects": {
    make: () =>
      Object.assign(new Error("many"), {
        rows: Array.from({ length: 50_000 }, (_, row) => ({ row, key: MARKER })),
      }),
    shows: "[left out: 49950 more entries]",
  },
  "a tree of 125,000 small objects, 50 wide": {
    make: () => {
      const wide = <T>(item: () => T) => Array.from({ length: 50 }, item);
      return Object.assign(new Error("wide"), {
        tree: wide(() => wide(() => wide(() => ({ key: MARKER })))),
      });
    },
    shows: "[left out: more than 1000 objects]",
  },
  "a Uint8Array of 1 MiB": {
    make: () => Object.assign(new Error("bytes"), { body: new Uint8Array(1024 * 1024) }),
    shows: "[binary data of 1048576 bytes]",
  },
  "an enumerable getter that throws": {
    make: () =>
      Object.defineProperty(new Error("store failed"), "row", {
        enumerable: true,
        get() {
          throw new Error(`no row for ${MARKER}`);
        },
      }),
    shows: "Error: store failed",
  },
} satisfies Record<string, { make: () => Error; shows: string }>;
type ErrorToCopy = keyof typeof ERRORS_TO_COPY;
const isErrorToCopy = (name: string): name is ErrorToCopy => Object.hasOwn(ERRORS_TO_COPY, name);
const errorsToCopy = Object.keys(ERRORS_TO_COPY).filter(isErrorToCopy);

describe("forLog", () => {
  const redact = redactor({ apiKey: MARKER });

  it.each(errorsToCopy)("copies %s quickly, bounded and with the key hidden", (name) => {
    const { make, shows } = ERRORS_TO_COPY[name];
    const error = make();
    const started = performance.now();
    const copy = forLog(error, redact);
    const elapsed = performance.now() - started;
    const text = inspect(copy, { depth: Infinity });
    expect(text).toContain(shows);
    expect(text).not.toContain(MARKER);
    expect(elapsed).toBeLessThan(50);
  });

  it("returns the class name and hidden message when a Proxy trap throws", () => {
    const copy = forLog(proxiedStoreError(), redact);
    expect(String(copy)).toBe(`StoreError: store failed for ${HIDDEN}`);
    expect(Object.keys(copy)).toEqual([]);
  });

  it("returns a fixed message when even the class name cannot be read", () => {
    const error = new Proxy(new Error(`refused ${MARKER}`), {
      ownKeys() {
        throw new Error(MARKER);
      },
      get() {
        throw new Error(MARKER);
      },
    });
    expect(String(forLog(error, redact))).toBe(
      "Error: The server could not copy this error for the log",
    );
  });

  it("copies a RedmineError with an own kind field", () => {
    const error = Object.defineProperty(
      new RedmineError({ kind: "network", message: `refused ${MARKER}` }),
      "kind",
      { value: "network", enumerable: true },
    );
    const copy = forLog(error, redact);
    expect(RedmineError.is(copy, "network")).toBe(true);
    expect(copy.message).toBe(`Network error: refused ${HIDDEN}`);
  });

  it("copies a RedmineError whose data reaches itself", () => {
    const data = { kind: "network" as const, message: `refused ${MARKER}`, self: {} };
    data.self = data;
    const copy = forLog(new RedmineError(data), redact);
    expect(RedmineError.is(copy, "network")).toBe(true);
    expect(copy).toMatchObject({ data: { message: `refused ${HIDDEN}` } });
    expect(inspect(copy)).toContain("[Circular");
  });

  it("returns a small error for a thrown object that has no prototype", () => {
    expect(forLog(Object.create(null), redact).message).toBe(
      "The server could not copy this error for the log",
    );
  });

  it("gives the copy no enumerable field the original lacks", () => {
    const copy = forLog(new Error(`refused ${MARKER}`), redact);
    expect(Object.keys(copy)).toEqual([]);
    expect(JSON.stringify(copy)).toBe("{}");
    expect(copy.message).toBe(`refused ${HIDDEN}`);
  });

  it("hides a bearer token that contains the API key whole", () => {
    const token = `tok_${MARKER}_suffix`;
    const copy = forLog(
      new Error(`refused ${token}`),
      redactor({ apiKey: MARKER }, { bearer: token }),
    );
    expect(copy.message).toBe(`refused ${HIDDEN}`);
  });

  it("gives an ArrayBuffer, a Buffer and a DataView as their size alone", () => {
    const copy = forLog(
      Object.assign(new Error("binary"), {
        buffer: new ArrayBuffer(8),
        node: Buffer.from(MARKER),
        view: new DataView(new ArrayBuffer(4)),
      }),
      redact,
    );
    expect(copy).toMatchObject({
      buffer: "[binary data of 8 bytes]",
      node: `[binary data of ${MARKER.length} bytes]`,
      view: "[binary data of 4 bytes]",
    });
  });

  it("keeps the prototype of the copy when a field is named __proto__", () => {
    const cause = JSON.parse('{"__proto__": {"polluted": true}}');
    const error = Object.defineProperty(new Error("store failed", { cause }), "__proto__", {
      value: { polluted: true },
      enumerable: true,
    });
    const copy = forLog(error, redact);
    expect(Object.getPrototypeOf(copy)).toBe(Error.prototype);
    expect(Object.getPrototypeOf(copy.cause)).toBe(Object.prototype);
    expect(Object.hasOwn(copy, "__proto__")).toBe(true);
  });

  it("keeps the prototype of the copy when a field named __proto__ is null", () => {
    const error = Object.defineProperty(new Error(`refused ${MARKER}`), "__proto__", {
      value: null,
      enumerable: true,
    });
    const copy = forLog(error, redact);
    expect(String(copy)).toBe(`Error: refused ${HIDDEN}`);
  });
});

const ERROR_PROTOTYPES = new Set<unknown>([
  Error.prototype,
  AggregateError.prototype,
  RedmineError.prototype,
]);

function valuesIn(root: unknown): Array<unknown> {
  const values: Array<unknown> = [];
  const seen = new Set<unknown>();
  const visit = (value: unknown) => {
    values.push(value);
    if (typeof value !== "object" || value === null || seen.has(value)) {
      return;
    }
    seen.add(value);
    for (const name of Object.getOwnPropertyNames(value)) {
      visit(Object.getOwnPropertyDescriptor(value, name)?.value);
    }
  };
  visit(root);
  return values;
}

function isAllowed(value: unknown): boolean {
  if (value === null || ["string", "number", "boolean", "undefined"].includes(typeof value)) {
    return true;
  }
  if (Array.isArray(value)) {
    return Object.getPrototypeOf(value) === Array.prototype;
  }
  if (typeof value !== "object") {
    return false;
  }
  const prototype: unknown = Object.getPrototypeOf(value);
  if (prototype === Object.prototype) {
    return true;
  }
  return (
    value instanceof Error &&
    ERROR_PROTOTYPES.has(prototype) &&
    typeof value.message === "string" &&
    typeof value.name === "string" &&
    typeof value.stack === "string"
  );
}

function withoutCycles() {
  const seen = new Set<unknown>();
  return (_: string, value: unknown) => {
    if (typeof value === "object" && value !== null) {
      if (seen.has(value)) {
        return "[cycle]";
      }
      seen.add(value);
    }
    return value;
  };
}

function expectNoKey(copy: Error) {
  const fields = Object.fromEntries(
    Object.getOwnPropertyNames(copy).map((name) => [
      name,
      Object.getOwnPropertyDescriptor(copy, name)?.value,
    ]),
  );
  const values = valuesIn(copy);
  const characters = values.filter((value) => typeof value === "string" && value.length === 1);
  const bytes = values.filter((value) => typeof value === "number");
  for (const shown of [
    inspect(copy, { depth: Infinity, showHidden: true }),
    JSON.stringify(fields, withoutCycles()),
    characters.join(""),
    String.fromCharCode(
      ...bytes.filter((byte) => Number.isInteger(byte) && byte >= 0 && byte < 256),
    ),
  ]) {
    expect(shown).not.toContain(MARKER);
    expect(shown).not.toContain(MARKER.slice(0, 12));
    expect(shown).not.toContain(KEY_AS_DECIMALS);
  }
  expect(values.filter((value) => !isAllowed(value))).toEqual([]);
}

const KEY_AS_DECIMALS = Buffer.from(MARKER).subarray(0, 8).join(",");

function expectPrintable(copy: Error) {
  expect(() => String(copy)).not.toThrow();
  expect(() => `${copy.message}`).not.toThrow();
  expect(() => inspect(copy, { depth: Infinity, showHidden: true })).not.toThrow();
  expect(() => JSON.stringify(copy, withoutCycles())).not.toThrow();
  expect(() => RedmineError.is(copy, "network")).not.toThrow();
}

describe("forLog builds the copy only from values it copied itself", () => {
  const redact = redactor({ apiKey: MARKER });

  it("copies the data of a RedmineError that also has 50 integer fields", () => {
    const error = Object.assign(
      new RedmineError(keyData()),
      Array.from({ length: 50 }, () => 0),
    );
    const copy = forLog(error, redact);
    expect(RedmineError.is(copy, "network")).toBe(true);
    expectNoKey(copy);
  });

  it("copies the data of a RedmineError when data is not enumerable", () => {
    const error = Object.defineProperty(new RedmineError(keyData()), "data", {
      value: keyData(),
      enumerable: false,
    });
    const copy = forLog(error, redact);
    expect(RedmineError.is(copy, "network")).toBe(true);
    expectNoKey(copy);
  });

  it("copies the data that an object made from RedmineError.prototype inherits", () => {
    const prototype = Object.create(RedmineError.prototype, { data: { value: keyData() } });
    expectNoKey(forLog(Object.create(prototype), redact));
  });

  it.each(["message", "name", "stack"])("turns a Buffer as %s into a label", (field) => {
    const error = Object.defineProperty(new Error("store failed"), field, {
      value: Buffer.from(MARKER),
    });
    const copy = forLog(error, redact);
    expect(Object.getOwnPropertyDescriptor(copy, field)?.value).toBe("[binary data of 34 bytes]");
    expectNoKey(copy);
  });

  it("turns a boxed string as message into hidden text", () => {
    const error = Object.defineProperty(new Error("store failed"), "message", {
      value: Object(MARKER),
    });
    const copy = forLog(error, redact);
    expect(copy.message).toBe(HIDDEN);
    expectNoKey(copy);
  });

  it("copies a 2 MiB Buffer as message quickly, as a label", () => {
    const message = Buffer.alloc(2 * 1024 * 1024, "x");
    const error = Object.defineProperty(new Error("store failed"), "message", { value: message });
    const started = performance.now();
    const copy = forLog(error, redact);
    expect(performance.now() - started).toBeLessThan(50);
    expect(Object.getOwnPropertyNames(copy)).toContain("message");
    expect(copy.message).toBe(`[binary data of ${message.length} bytes]`);
  });

  it("unwraps a boxed string, number, boolean and bigint in a field", () => {
    const copy = forLog(
      Object.assign(new Error("store failed"), {
        detail: Object(MARKER),
        count: Object(3),
        ok: Object(true),
        big: Object(10n),
      }),
      redact,
    );
    expect(copy).toMatchObject({ detail: HIDDEN, count: 3, ok: true, big: "10" });
    expectNoKey(copy);
  });

  it("reads no more than 50 fields of an object", () => {
    let reads = 0;
    const store = Object.defineProperties(
      {},
      Object.fromEntries(
        Array.from({ length: 200 }, (_, field) => [
          `field${field}`,
          { enumerable: true, get: () => ++reads },
        ]),
      ),
    );
    forLog(Object.assign(new Error("store failed"), { store }), redact);
    expect(reads).toBe(50);
  });

  it("copies 50 fields that wrap one shared 1 MiB string quickly", () => {
    const shared = Object(`${"x".repeat(1024 * 1024)}${MARKER}`);
    const error = Object.assign(
      new Error("store failed"),
      Object.fromEntries(Array.from({ length: 50 }, (_, field) => [`field${field}`, shared])),
    );
    const started = performance.now();
    const copy = forLog(error, redact);
    expect(performance.now() - started).toBeLessThan(100);
    expect(inspect(copy, { maxStringLength: Infinity })).not.toContain(MARKER);
  });

  it("gives a function field as a label with nothing of the function", () => {
    const copy = forLog(
      Object.assign(new Error("store failed"), {
        retry: Object.assign(() => 1, { secret: MARKER }),
      }),
      redact,
    );
    expect(copy).toMatchObject({ retry: "[function]" });
    expectNoKey(copy);
  });

  it("gives a symbol field as a label with nothing of its description", () => {
    const copy = forLog(Object.assign(new Error("store failed"), { tag: Symbol(MARKER) }), redact);
    expect(copy).toMatchObject({ tag: "[symbol]" });
    expectNoKey(copy);
  });

  it("labels binary data without reading a constructor it can forge", () => {
    const bytes = Object.defineProperty(new Uint8Array(4), "constructor", {
      value: { name: MARKER },
    });
    const copy = forLog(Object.assign(new Error("store failed"), { bytes }), redact);
    expect(copy).toMatchObject({ bytes: "[binary data of 4 bytes]" });
    expectNoKey(copy);
  });

  it("keeps the kind of a RedmineError whose cause uses up the count of objects", () => {
    const cause = Object.assign(new Error("store failed"), {
      rows: Array.from({ length: 50 }, () => Array.from({ length: 50 }, () => ({ key: MARKER }))),
    });
    const copy = forLog(new RedmineError(keyData(), { cause }), redact);
    expect(RedmineError.is(copy, "network")).toBe(true);
    expect(JSON.stringify(copy)).toContain('"kind":"network"');
    expectNoKey(copy);
  });

  it("copies an error made in another realm as an error", () => {
    const error = asInput<Error>(
      runInNewContext('Object.assign(new TypeError("refused " + key), { cause: { key }, key })', {
        key: MARKER,
      }),
    );
    const copy = forLog(error, redact);
    expect(String(copy)).toBe(`TypeError: refused ${HIDDEN}`);
    expect(copy).toMatchObject({ key: HIDDEN, cause: { key: HIDDEN } });
    expect(copy.stack).toContain("TypeError");
    expectNoKey(copy);
  });
});

const keyBytes = () => new Uint8Array(Buffer.from(MARKER));
const keyData = () => ({ kind: "network" as const, message: `refused ${MARKER}` });
const unlistable = <T extends object>(value: T) =>
  new Proxy(value, {
    ownKeys() {
      throw new Error(`no keys for ${MARKER}`);
    },
  });
const cutValidation = () =>
  new RedmineError(
    asInput<RedmineError["data"]>({
      kind: "validation",
      ...Object.fromEntries(Array.from({ length: 49 }, (_, field) => [`a${field}`, field])),
      messages: [`Key ${MARKER} is invalid`],
    }),
  );

const HOSTILE = {
  "a Uint8Array of the key thrown as it is": () => keyBytes(),
  "a Uint8Array of the key as message": () =>
    Object.defineProperty(new Error("e"), "message", { value: keyBytes() }),
  "a Uint8Array of the key as name": () =>
    Object.defineProperty(new Error("e"), "name", { value: keyBytes() }),
  "a Uint8Array of the key as stack": () =>
    Object.defineProperty(new Error("e"), "stack", { value: keyBytes() }),
  "a Uint8Array of the key as message when the copy falls back": () =>
    unlistable(Object.defineProperty(new Error("e"), "message", { value: keyBytes() })),
  "a Uint8Array of the key as the class name when the copy falls back": () => {
    const Named = Object.defineProperty(class extends Error {}, "name", { value: keyBytes() });
    return unlistable(new Named("e"));
  },
  "a 10 MiB Uint8Array thrown as it is": () => new Uint8Array(10 * 1024 * 1024),
  "a Proxy over a boxed string of the key": () =>
    Object.assign(new Error("e"), { detail: new Proxy(Object(MARKER), {}) }),
  "a Proxy over a Buffer of the key": () =>
    Object.assign(new Error("e"), { detail: new Proxy(Buffer.from(MARKER), {}) }),
  "a Proxy over a Uint8Array of the key": () =>
    Object.assign(new Error("e"), { detail: new Proxy(keyBytes(), {}) }),
  "a Proxy over a 1 MiB Uint8Array": () =>
    Object.assign(new Error("e"), { detail: new Proxy(new Uint8Array(1024 * 1024), {}) }),
  "a name that is an object": () =>
    Object.assign(new Error("e"), { name: { toString: () => "Err", valueOf: 1 } }),
  "an own toString method": () =>
    Object.assign(new Error("boom"), {
      toString() {
        return "hi";
      },
    }),
  "a RedmineError whose data getter answers null the second time": () => {
    let reads = 0;
    return Object.defineProperty(new RedmineError(keyData()), "data", {
      enumerable: true,
      get: () => (++reads === 1 ? keyData() : null),
    });
  },
  "a validation RedmineError whose messages the limits cut, as a cause": () =>
    Object.assign(new Error(`outer for ${MARKER}`, { cause: cutValidation() }), { key: MARKER }),
  "a RedmineError with a forged kind, as a cause": () =>
    new Error("outer", {
      cause: Object.defineProperty(new RedmineError(keyData()), "data", {
        value: { kind: "transition_not_allowed" },
        enumerable: true,
      }),
    }),
  "an AggregateError from another realm": () =>
    asInput<Error>(
      runInNewContext('new AggregateError([new Error("inner " + key)], "outer " + key)', {
        key: MARKER,
      }),
    ),
  "an ArrayBuffer and a SharedArrayBuffer from another realm": () =>
    Object.assign(new Error("e"), {
      buffer: runInNewContext("new ArrayBuffer(8)"),
      shared: runInNewContext("new SharedArrayBuffer(8)"),
    }),
  "a RedmineError with many hostile fields": () => {
    const shared = { key: MARKER, self: {} };
    shared.self = shared;
    return Object.defineProperties(new RedmineError(keyData(), { cause: shared }), {
      message: { value: Buffer.from(MARKER) },
      name: { value: Object(MARKER) },
      [MARKER]: { value: MARKER, enumerable: true },
      api_key: { value: MARKER, enumerable: true },
      fields: {
        enumerable: true,
        get: () => ({
          retry: Object.assign(() => 1, { secret: MARKER }),
          tag: Symbol(MARKER),
          boxed: Object(MARKER),
          bytes: Buffer.from(MARKER),
          map: new Map([[MARKER, MARKER]]),
          date: new Date(0),
          big: 10n,
          nested: [[[[[[{ key: MARKER }]]]]]],
          inner: new AggregateError([new TypeError(MARKER)], MARKER),
        }),
      },
    });
  },
  ...Object.fromEntries(errorsToCopy.map((name) => [name, ERRORS_TO_COPY[name].make])),
} satisfies Record<string, () => object>;
type Hostile = keyof typeof HOSTILE;
const isHostile = (name: string): name is Hostile => Object.hasOwn(HOSTILE, name);
const hostile = Object.keys(HOSTILE).filter(isHostile);

describe("forLog, given a hostile error", () => {
  const redact = redactor({ apiKey: MARKER });

  it.each(hostile)("copies %s with only allowed values, and the copy prints five ways", (name) => {
    const copy = forLog(HOSTILE[name](), redact);
    expectNoKey(copy);
    expectPrintable(copy);
  });

  it.each<[Hostile, string]>([
    ["a Uint8Array of the key thrown as it is", "[binary data of 34 bytes]"],
    ["a Uint8Array of the key as message", "[binary data of 34 bytes]"],
    ["a Uint8Array of the key as message when the copy falls back", "[binary data of 34 bytes]"],
    ["a 10 MiB Uint8Array thrown as it is", `[binary data of ${10 * 1024 * 1024} bytes]`],
  ])("gives %s as a label in the message", (name, label) => {
    expect(forLog(HOSTILE[name](), redact).message).toBe(label);
  });

  it("gives a Uint8Array as name a label, also in the stack", () => {
    const copy = forLog(HOSTILE["a Uint8Array of the key as name"](), redact);
    expect(copy.name).toBe("[binary data of 34 bytes]");
    expect(copy.stack).toContain("[binary data of 34 bytes]");
  });

  it("gives a Uint8Array as the class name a label when the copy falls back", () => {
    const copy = forLog(
      HOSTILE["a Uint8Array of the key as the class name when the copy falls back"](),
      redact,
    );
    expect(String(copy)).toBe("[binary data of 34 bytes]: e");
  });

  it.each<[Hostile, string]>([
    ["a Proxy over a boxed string of the key", "[boxed value]"],
    ["a Proxy over a Buffer of the key", "[binary data]"],
    ["a Proxy over a Uint8Array of the key", "[binary data]"],
  ])("gives %s as a label", (name, label) => {
    expect(forLog(HOSTILE[name](), redact)).toMatchObject({ detail: label });
  });

  it("copies a Proxy over a 1 MiB Uint8Array quickly", () => {
    const error = HOSTILE["a Proxy over a 1 MiB Uint8Array"]();
    const started = performance.now();
    forLog(error, redact);
    expect(performance.now() - started).toBeLessThan(50);
  });

  it("keeps the name it read when an own name field is an object", () => {
    expect(String(forLog(HOSTILE["a name that is an object"](), redact))).toBe("Err: e");
  });

  it("leaves out an own toString method", () => {
    expect(String(forLog(HOSTILE["an own toString method"](), redact))).toBe("Error: boom");
  });

  it("reads the data of a RedmineError once", () => {
    const copy = forLog(
      HOSTILE["a RedmineError whose data getter answers null the second time"](),
      redact,
    );
    expect(RedmineError.is(copy, "network")).toBe(true);
  });

  it.each<Hostile>([
    "a validation RedmineError whose messages the limits cut, as a cause",
    "a RedmineError with a forged kind, as a cause",
  ])("keeps the outer error when it cannot rebuild %s", (name) => {
    const copy = forLog(HOSTILE[name](), redact);
    expect(copy.message).toMatch(/^outer/);
    expect(copy.cause).toBeInstanceOf(Error);
    expect(copy.cause).not.toBeInstanceOf(RedmineError);
    expect(copy.cause).toMatchObject({ name: "RedmineError" });
  });

  it("copies the inner errors of an AggregateError from another realm", () => {
    const copy = forLog(HOSTILE["an AggregateError from another realm"](), redact);
    expect(copy).toBeInstanceOf(AggregateError);
    expect(copy).toMatchObject({ errors: [{ message: `inner ${HIDDEN}` }] });
  });

  it("copies a cause in full on a runtime without SharedArrayBuffer", () => {
    const shared = Object.getOwnPropertyDescriptor(globalThis, "SharedArrayBuffer");
    Reflect.deleteProperty(globalThis, "SharedArrayBuffer");
    try {
      const cause = Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" });
      const copy = forLog(new TypeError("fetch failed", { cause }), redact);
      expect(copy.cause).toMatchObject({ message: "connect ECONNREFUSED", code: "ECONNREFUSED" });
      expect(copy.stack).not.toContain("at fallback");
    } finally {
      if (shared !== undefined) {
        Object.defineProperty(globalThis, "SharedArrayBuffer", shared);
      }
    }
  });

  it("keeps an enumerable errors field of a plain error as a field", () => {
    const copy = forLog(
      Object.assign(new Error("bad"), { name: "ValidationError", errors: ["a"] }),
      redact,
    );
    expect(copy).not.toBeInstanceOf(AggregateError);
    expect(JSON.stringify(copy)).toBe('{"errors":["a"]}');
  });

  it("copies an AggregateError of this realm as an AggregateError", () => {
    const copy = forLog(new AggregateError([new Error(`inner ${MARKER}`)], "outer"), redact);
    expect(copy).toBeInstanceOf(AggregateError);
    expect(Object.keys(copy)).toEqual([]);
    expect(copy).toMatchObject({ errors: [{ message: `inner ${HIDDEN}` }] });
  });

  it("labels an ArrayBuffer and a SharedArrayBuffer from another realm", () => {
    const copy = forLog(
      HOSTILE["an ArrayBuffer and a SharedArrayBuffer from another realm"](),
      redact,
    );
    expect(copy).toMatchObject({
      buffer: "[binary data of 8 bytes]",
      shared: "[binary data of 8 bytes]",
    });
  });
});

describe("the handler, when copying an error for the log fails", () => {
  it("answers 503 and gives onError the class name and hidden message, once", async () => {
    const errors: Array<Error> = [];
    const handle = createRedmineMcpHandler({
      baseUrl,
      publicUrl: "http://localhost/mcp",
      verifier: {
        issuer: "https://auth.example.com",
        verify: async () => {
          throw proxiedStoreError();
        },
      },
      onError: (error) => errors.push(error),
    });
    const response = await handle(toolCall({ authorization: `Bearer ${MARKER}` }));
    expect(response.status).toBe(503);
    expect(errors.map(String)).toEqual([`StoreError: store failed for ${HIDDEN}`]);
  });
});

describe.each(errorsToCopy)("the handler, when code it was given throws %s", (name) => {
  const { make } = ERRORS_TO_COPY[name];

  it("answers 503 to a bearer token the verifier fails on, and gives onError the key hidden", async () => {
    const errors: Array<Error> = [];
    const handle = createRedmineMcpHandler({
      baseUrl,
      publicUrl: "http://localhost/mcp",
      verifier: {
        issuer: "https://auth.example.com",
        verify: async () => {
          throw make();
        },
      },
      onError: (error) => errors.push(error),
    });
    const response = await handle(toolCall({ authorization: `Bearer ${MARKER}` }));
    expect(response.status).toBe(503);
    expect(errors).toHaveLength(1);
    expect(shown(errors)).not.toContain(MARKER);
  });

  it("answers 503 to a body over 64 KiB whose key check fails, and gives onError the key hidden", async () => {
    const errors: Array<Error> = [];
    const handle = createRedmineMcpHandler({
      baseUrl,
      fetch: async () => {
        throw make();
      },
      onError: (error) => errors.push(error),
    });
    const response = await handle(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: toolsList({ "x-redmine-api-key": MARKER }).headers,
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/list",
          params: { _meta: { padding: "x".repeat(70 * 1024) } },
        }),
      }),
    );
    expect(response.status).toBe(503);
    expect(errors).toHaveLength(1);
    expect(shown(errors)).not.toContain(MARKER);
  });
});

describe("createRedmineMcpServer", () => {
  it.each<[string, Auth]>([
    ["apiKey", { apiKey: MARKER }],
    ["a bearer string", { bearer: MARKER }],
    ["a BearerSource", { bearer: { token: () => MARKER } }],
    ["basic credentials", { basic: { login: "jsmith", password: MARKER } }],
  ])("writes no log line with %s, whatever Redmine repeats", async (_, auth) => {
    const logged = await consoleDuring(async () => {
      for (const name of echoes) {
        echo = name;
        const client = await connect({ baseUrl, auth, retry: false });
        const result = await client.callTool({ name: "issue_statuses_list", arguments: {} });
        expect(result.isError).toBe(true);
      }
    });
    expect(logged).toBe("");
  });
});
