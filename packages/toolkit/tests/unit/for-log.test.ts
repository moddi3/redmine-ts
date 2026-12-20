import { inspect } from "node:util";
import { runInNewContext } from "node:vm";
import { RedmineError } from "@redmine-ts/sdk";
import { describe, expect, it } from "vite-plus/test";
import { forLog, redactor } from "../../src/index.ts";
import type { Redact } from "../../src/index.ts";
import { makeErrorsToCopy, proxiedStoreError } from "../errors-to-copy.ts";
import { asInput } from "../input.ts";

const MARKER = "SYNTHETIC-KEY-0123456789abcdef0123";
const HIDDEN = "[hidden by @redmine-ts/toolkit]";

const ERRORS_TO_COPY = makeErrorsToCopy(MARKER);
type ErrorToCopy = keyof typeof ERRORS_TO_COPY;
const isErrorToCopy = (name: string): name is ErrorToCopy => Object.hasOwn(ERRORS_TO_COPY, name);
const errorsToCopy = Object.keys(ERRORS_TO_COPY).filter(isErrorToCopy);

describe("forLog", () => {
  const redact = redactor({ apiKey: MARKER });

  it.each(errorsToCopy)("copies %s bounded and with the key hidden", (name) => {
    const { make, shows } = ERRORS_TO_COPY[name];
    const text = inspect(forLog(make(), redact), { depth: Infinity });
    expect(text).toContain(shows);
    expect(text).not.toContain(MARKER);
  });

  it("returns the class name and hidden message when a Proxy trap throws", () => {
    const copy = forLog(proxiedStoreError(MARKER), redact);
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
      "Error: forLog could not copy this error for the log",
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
      "forLog could not copy this error for the log",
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

interface Counted {
  redact: Redact;
  characters: () => number;
}

/** Wraps `redact` to count the characters of text it is given, which bounds the work of a copy. */
function counting(redact: Redact): Counted {
  let characters = 0;
  const counted = new Proxy(redact, {
    apply: (target, _self, [text]: [string]): string => {
      characters += text.length;
      return target(text);
    },
  });
  return { redact: counted, characters: () => characters };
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

  it("copies a 2 MiB Buffer as message as a label, reading its text once in the stack", () => {
    const message = Buffer.alloc(2 * 1024 * 1024, "x");
    const error = Object.defineProperty(new Error("store failed"), "message", { value: message });
    const counted = counting(redact);
    const copy = forLog(error, counted.redact);
    expect(counted.characters()).toBeLessThan(message.length + 10_000);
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

  it("copies 50 fields that wrap one shared 1 MiB string as text, reading each once", () => {
    const text = `${"x".repeat(1024 * 1024)}${MARKER}`;
    const shared = Object(text);
    const error = Object.assign(
      new Error("store failed"),
      Object.fromEntries(Array.from({ length: 50 }, (_, field) => [`field${field}`, shared])),
    );
    const counted = counting(redact);
    const copy = forLog(error, counted.redact);
    expect(counted.characters()).toBeLessThan(50 * text.length + 10_000);
    expect(copy).toMatchObject({ field0: `${"x".repeat(1024 * 1024)}${HIDDEN}` });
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

  it("copies a Proxy over a 1 MiB Uint8Array without listing or reading its bytes", () => {
    let reads = 0;
    const detail = new Proxy(new Uint8Array(1024 * 1024), {
      ownKeys: (target) => {
        reads += target.length;
        return Reflect.ownKeys(target);
      },
      getOwnPropertyDescriptor: (target, key) => {
        reads++;
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    const copy = forLog(Object.assign(new Error("e"), { detail }), redact);
    expect(copy).toMatchObject({ detail: "[binary data]" });
    expect(reads).toBeLessThan(100);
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
