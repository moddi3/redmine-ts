import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { inspect } from "node:util";
import type { Auth } from "@redmine-ts/sdk";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { connect } from "../connect.ts";
import { parseCli } from "../../src/config.ts";
import { createRedmineMcpHandler } from "../../src/index.ts";
import type { BearerGrant, BearerVerifier } from "../../src/index.ts";
import { stdioServer } from "../../src/stdio.ts";

const MARKER = "SYNTHETIC-KEY-0123456789abcdef0123";
const HIDDEN = "[hidden by @redmine-ts/mcp]";

/** How the fake Redmine repeats the credential a request carried, as a proxy or a plugin might. */
const ECHOES: Record<
  string,
  (credential: string) => {
    status: number;
    type: string;
    body: string;
    headers?: Record<string, string>;
  }
> = {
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
};
type Echo = keyof typeof ECHOES;
const echoes = Object.keys(ECHOES);

let echo: Echo = "a 422 that names it";

/** The credential as the request carried it: the key, the bearer token, or the basic password. */
function credentialOf(headers: Headers): string {
  const key = headers.get("x-redmine-api-key");
  if (key !== null) return key;
  const [scheme, value = ""] = (headers.get("authorization") ?? "").split(" ");
  return scheme === "Basic" ? atob(value).split(":")[1]! : value;
}

const redmine = createServer((request, response) => {
  const headers = new Headers(request.headers as Record<string, string>);
  const { status, type, body, headers: extra } = ECHOES[echo]!(credentialOf(headers));
  response.writeHead(status, { "content-type": type, ...extra }).end(body);
});
let baseUrl: string;

beforeAll(async () => {
  await new Promise<void>((done) => redmine.listen(0, "127.0.0.1", done));
  baseUrl = `http://127.0.0.1:${(redmine.address() as AddressInfo).port}`;
});
afterAll(() => redmine.close());
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

/** Everything a log line could show of the values given to onError: message, data, cause, stack. */
const shown = (errors: readonly unknown[]) =>
  errors.map((error) => inspect(error, { depth: 10 })).join("\n");

/** Every console line the server writes while `run` runs, as console.error writes it to stderr. */
async function consoleDuring(run: () => Promise<void>): Promise<string> {
  const lines: string[] = [];
  for (const method of ["error", "warn", "log", "info", "debug"] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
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
    const errors: Error[] = [];
    const handle = createRedmineMcpHandler({ baseUrl, onError: (error) => errors.push(error) });
    await handle(toolsList({ "x-redmine-api-key": MARKER }));
    expect(errors).toHaveLength(1);
    expect(shown(errors)).toContain(HIDDEN);
    expect(shown(errors)).not.toContain(MARKER);
  });

  it("the stdio server hides REDMINE_API_KEY in what it gives onError for the key check", async () => {
    echo = name;
    const errors: Error[] = [];
    const command = parseCli([], { REDMINE_URL: baseUrl, REDMINE_API_KEY: MARKER });
    if (command.kind !== "serve") throw new Error(`expected serve, got ${command.kind}`);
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
      const errors: Error[] = [];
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
  /** Runs cli.ts in this process, as `redmine-mcp` with `argv`, and returns what it wrote to stderr. */
  async function cli(
    argv: string[],
    env: Record<string, string>,
    drive: (lines: string[]) => Promise<void>,
  ) {
    const lines: string[] = [];
    vi.spyOn(console, "error").mockImplementation((line: unknown) => void lines.push(String(line)));
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
    vi.stubEnv("REDMINE_API_KEY", env.REDMINE_API_KEY ?? "");
    const argvBefore = process.argv;
    const signals = new Set(process.listeners("SIGTERM"));
    process.argv = [process.execPath, "redmine-mcp", ...argv];
    try {
      vi.resetModules();
      await import("../../src/cli.ts");
      await drive(lines);
    } finally {
      process.argv = argvBefore;
      // The CLI stops on SIGTERM; call its listener only, not the test runner's.
      for (const stop of process.listeners("SIGTERM")) if (!signals.has(stop)) stop("SIGTERM");
    }
    return lines.join("\n");
  }

  async function until<T>(read: () => T | undefined): Promise<T> {
    for (let tries = 0; tries < 200; tries++) {
      const value = read();
      if (value !== undefined) return value;
      await new Promise((resolve) => setTimeout(resolve, 10));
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
    const errors: Error[] = [];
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

describe("an error that the embedder's verifier throws", () => {
  it("reaches onError with the bearer token it was checking hidden", async () => {
    const errors: Error[] = [];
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
