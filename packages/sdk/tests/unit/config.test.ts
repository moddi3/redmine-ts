import * as fc from "fast-check";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { allows, resolveConfig } from "../../src/core/config.ts";
import type { Access } from "../../src/core/config.ts";
import type { HttpMethod } from "../../src/core/op.ts";
import { createEngine } from "../../src/core/engine.ts";
import { isRedmineError } from "../../src/core/errors.ts";
import type { RedmineError } from "../../src/core/errors.ts";
import { ACCESS_MODES, isAtLeastAsStrict } from "../../src/index.ts";
import type { RedmineConfig } from "../../src/index.ts";
import { asInput } from "../input.ts";
import { settings } from "../properties.ts";
import { json } from "./fixtures/fake-fetch.ts";
import { ops } from "./fixtures/registry.ts";

afterEach(() => vi.unstubAllGlobals());

function refusal(config: Parameters<typeof resolveConfig>[0]): RedmineError {
  try {
    resolveConfig(config);
  } catch (error) {
    if (isRedmineError(error)) {
      return error;
    }
    throw error;
  }
  throw new Error("expected resolveConfig to throw");
}

describe("baseUrl", () => {
  test.each([
    ["https://h.example/redmine", "https://h.example/redmine/"],
    ["https://h.example/redmine/", "https://h.example/redmine/"],
    ["https://h.example", "https://h.example/"],
    ["http://localhost:3000/", "http://localhost:3000/"],
    [new URL("https://h.example/a/b"), "https://h.example/a/b/"],
  ])("%s resolves to %s", (baseUrl, expected) => {
    expect(resolveConfig({ baseUrl }).base.href).toBe(expected);
  });

  test("userinfo is refused without echoing the password", () => {
    const error = refusal({ baseUrl: "https://admin:hunter2@h.example/" });

    expect(error.kind).toBe("invalid_input");
    expect(error.message).not.toContain("hunter2");
  });

  test.each(["ftp://h.example/", "file:///etc/passwd", "not a url", "//h.example/"])(
    "%s is refused",
    (baseUrl) => {
      expect(refusal({ baseUrl }).kind).toBe("invalid_input");
    },
  );
});

describe("options", () => {
  test("an undeclared version stays undefined and a known one is kept", () => {
    expect(resolveConfig({ baseUrl: "https://h.example" }).version).toBeUndefined();
    expect(resolveConfig({ baseUrl: "https://h.example", version: "6.1" }).version).toBe("6.1");
  });

  test.each([
    ["an unsupported version", { version: asInput<RedmineConfig["version"]>("5.1") }],
    ["a zero timeout", { timeoutMs: 0 }],
    ["a timeout a timer cannot hold", { timeoutMs: 2 ** 31 }],
    ["a fractional concurrency", { maxConcurrent: 1.5 }],
    ["zero concurrency", { maxConcurrent: 0 }],
    ["a negative retry count", { retry: { attempts: -1 } }],
    ["an empty api key", { auth: { apiKey: "" } }],
    ["an unknown access mode", { access: asInput<RedmineConfig["access"]>("write-only") }],
    ["a basic login with a colon", { auth: { basic: { login: "a:b", password: "x" } } }],
  ])("refuses %s", (_name, options) => {
    expect(refusal({ baseUrl: "https://h.example", ...options }).kind).toBe("invalid_input");
  });

  test("the longest timeout a timer holds is kept", () => {
    expect(resolveConfig({ baseUrl: "https://h.example", timeoutMs: 2 ** 31 - 1 }).timeoutMs).toBe(
      2 ** 31 - 1,
    );
  });

  test("defaults", () => {
    const config = resolveConfig({ baseUrl: "https://h.example" });

    expect(config).toMatchObject({
      timeoutMs: 30_000,
      maxConcurrent: 4,
      retry: { attempts: 2, baseMs: 250, maxMs: 5000 },
      normalize: true,
      access: "full",
    });
    expect(resolveConfig({ baseUrl: "https://h.example", retry: false }).retry).toBeNull();
    expect(resolveConfig({ baseUrl: "https://h.example", retry: { attempts: 5 } }).retry).toEqual({
      attempts: 5,
      baseMs: 250,
      maxMs: 5000,
    });
  });

  test("the default fetch is the current global one, called as a function", async () => {
    const seen: Array<string> = [];
    vi.stubGlobal("fetch", function (this: unknown, input: string) {
      if (this !== undefined && this !== globalThis) {
        throw new TypeError("Illegal invocation");
      }
      seen.push(input);
      return Promise.resolve(json({ issue: { id: 1 } }));
    });
    const engine = createEngine(resolveConfig({ baseUrl: "https://h.example/redmine" }), {
      currentUser: ops.getCurrentUser,
    });
    const call: Promise<unknown> = engine.call(ops.getIssue, { issue_id: 1 });
    await call;

    expect(seen).toEqual(["https://h.example/redmine/issues/1.json"]);
  });
});

describe("access modes", () => {
  test("go from least to most strict, each refusing what the ones before it refuse", () => {
    expect(ACCESS_MODES).toEqual(["full", "no-delete", "read-only"]);
    const pairs = ACCESS_MODES.flatMap((mode) =>
      ACCESS_MODES.filter((than) => isAtLeastAsStrict(mode, than)).map(
        (than) => `${mode} >= ${than}`,
      ),
    );
    expect(pairs).toEqual([
      "full >= full",
      "no-delete >= full",
      "no-delete >= no-delete",
      "read-only >= full",
      "read-only >= no-delete",
      "read-only >= read-only",
    ]);
  });

  test("allow a method in a mode whenever a stricter mode allows it", async () => {
    const sends = (mode: Access, method: HttpMethod) => mode === "full" || allows(mode, method);
    await fc.assert(
      fc.property(
        fc.constantFrom(...ACCESS_MODES),
        fc.constantFrom(...ACCESS_MODES),
        fc.constantFrom<HttpMethod>("GET", "POST", "PUT", "PATCH", "DELETE"),
        (strict, loose, method) => {
          fc.pre(isAtLeastAsStrict(strict, loose) && sends(strict, method));
          expect(sends(loose, method)).toBe(true);
        },
      ),
      settings(),
    );
  });
});
