import { once } from "node:events";
import { createServer } from "node:http";
import { inspect } from "node:util";
import { RedmineError } from "@redmine-ts/sdk";
import type { Auth } from "@redmine-ts/sdk";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { connect } from "../connect.ts";
import { makeErrorsToCopy, proxiedStoreError } from "../../../toolkit/tests/errors-to-copy.ts";
import { portOf } from "../../../toolkit/tests/input.ts";
import { parseCli } from "../../src/config.ts";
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
  const logged = new EventTarget();

  async function cli(
    argv: Array<string>,
    env: Record<string, string>,
    drive: (lines: Array<string>) => Promise<void>,
  ) {
    const lines: Array<string> = [];
    vi.spyOn(console, "error").mockImplementation((line: unknown) => {
      lines.push(String(line));
      logged.dispatchEvent(new Event("line"));
    });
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

  /** Waits for the CLI to log the line that `read` finds. */
  async function until<T>(read: () => T | undefined): Promise<T> {
    for (let value = read(); ; value = read()) {
      if (value !== undefined) {
        return value;
      }
      await once(logged, "line");
    }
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

const ERRORS_TO_COPY = makeErrorsToCopy(MARKER);
type ErrorToCopy = keyof typeof ERRORS_TO_COPY;
const isErrorToCopy = (name: string): name is ErrorToCopy => Object.hasOwn(ERRORS_TO_COPY, name);
const errorsToCopy = Object.keys(ERRORS_TO_COPY).filter(isErrorToCopy);

describe("the handler, when copying an error for the log fails", () => {
  it("answers 503 and gives onError the class name and hidden message, once", async () => {
    const errors: Array<Error> = [];
    const handle = createRedmineMcpHandler({
      baseUrl,
      publicUrl: "http://localhost/mcp",
      verifier: {
        issuer: "https://auth.example.com",
        verify: async () => {
          throw proxiedStoreError(MARKER);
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
