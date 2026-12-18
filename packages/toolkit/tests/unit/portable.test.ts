import { Ajv2020 } from "ajv/dist/2020.js";
import addFormatsModule from "ajv-formats";
import { describe, expect, it } from "vite-plus/test";
import { portable } from "../../src/portable.ts";
import type { Schema } from "../../src/tools.ts";

// ajv-formats is CommonJS with its plugin on `default`.
const addFormats = addFormatsModule.default;

const PROBES: ReadonlyArray<unknown> = [
  null,
  true,
  0,
  1,
  -1,
  1.5,
  "",
  "a",
  "monospace",
  "2026-10-23",
  [],
  ["a"],
  [1, "a"],
  {},
  { id: 1 },
  { id: "1" },
  { id: 1, extra: true },
];

const CASES: ReadonlyArray<{ name: string; schema: Schema; expected: Schema }> = [
  {
    name: "a nullable string keeps its annotations on the anyOf and its constraints on the string",
    schema: {
      description: "Start date.",
      default: null,
      type: ["string", "null"],
      format: "date",
    },
    expected: {
      description: "Start date.",
      default: null,
      anyOf: [{ type: "string", format: "date" }, { type: "null" }],
    },
  },
  {
    name: "a number constraint goes to the integer branch",
    schema: { type: ["integer", "null"], minimum: 0 },
    expected: { anyOf: [{ type: "integer", minimum: 0 }, { type: "null" }] },
  },
  {
    name: "each branch takes the enum values of its type",
    schema: { type: ["string", "null"], enum: ["monospace", "proportional", null] },
    expected: {
      anyOf: [{ type: "string", enum: ["monospace", "proportional"] }, { type: "null" }],
    },
  },
  {
    name: "a branch no enum value fits is dropped",
    schema: { type: ["string", "number"], enum: ["a"] },
    expected: { anyOf: [{ type: "string", enum: ["a"] }] },
  },
  {
    name: "object keywords go to the object branch",
    schema: {
      type: ["object", "null"],
      properties: { id: { type: "integer" } },
      required: ["id"],
      additionalProperties: false,
    },
    expected: {
      anyOf: [
        {
          type: "object",
          properties: { id: { type: "integer" } },
          required: ["id"],
          additionalProperties: false,
        },
        { type: "null" },
      ],
    },
  },
  {
    name: "a split nested alone in an anyOf merges into it, and nested schemas are rewritten",
    schema: {
      anyOf: [
        { type: ["string", "number"] },
        { type: "array", items: { type: ["string", "number"] }, minItems: 1 },
      ],
    },
    expected: {
      anyOf: [
        { type: "string" },
        { type: "number" },
        { type: "array", items: { anyOf: [{ type: "string" }, { type: "number" }] }, minItems: 1 },
      ],
    },
  },
  {
    name: "empty items and additionalProperties schemas are dropped",
    schema: {
      type: "object",
      properties: { id: { type: "integer" }, tags: { type: "array", items: {} } },
      additionalProperties: {},
    },
    expected: {
      type: "object",
      properties: { id: { type: "integer" }, tags: { type: "array" } },
    },
  },
];

describe("portable", () => {
  it.each(CASES)("$name", ({ schema, expected }) => {
    expect(portable(schema)).toEqual(expected);
  });

  it.each(CASES)("accepts exactly what the original accepts: $name", ({ schema }) => {
    const ajv = new Ajv2020({ strict: false });
    addFormats(ajv);
    const before = ajv.compile(schema);
    const after = ajv.compile(portable(schema));
    for (const probe of PROBES) {
      for (const value of [probe, { value: probe }, [probe]]) {
        expect(after(value), JSON.stringify(value)).toBe(before(value));
      }
    }
  });
});
