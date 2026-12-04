import { Ajv2020 } from "ajv/dist/2020.js";
import addFormatsModule from "ajv-formats";
import type { Tool } from "@modelcontextprotocol/client";
import { expect } from "vite-plus/test";

// ajv-formats is CommonJS with its plugin on `default`.
const addFormats = addFormatsModule.default;

export function createAjv(): Ajv2020 {
  const ajv = new Ajv2020({ strict: true, allowUnionTypes: true, allErrors: true });
  addFormats(ajv);
  return ajv;
}

export function checkedOutput<T>(
  ajv: Ajv2020,
  tools: ReadonlyArray<Tool>,
  name: string,
  value: unknown,
): T {
  const validate = ajv.compile<T>(tools.find((tool) => tool.name === name)!.outputSchema!);
  if (validate(value)) {
    return value;
  }
  expect(validate.errors, name).toEqual([]);
  return expect.unreachable(name);
}
