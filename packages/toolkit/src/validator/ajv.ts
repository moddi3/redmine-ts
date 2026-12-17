import { Ajv2020 } from "ajv/dist/2020.js";
import addFormatsModule from "ajv-formats";
import type { Schema } from "../tools.ts";
import type { Validate } from "./validate.ts";

const addFormats = addFormatsModule.default;

let ajv: Ajv2020 | undefined;

/** Ajv as `@modelcontextprotocol/server` sets it up on Node and Bun, so a refusal reads the same. */
export function compile(schema: Schema): Validate {
  if (ajv === undefined) {
    ajv = new Ajv2020({
      strict: false,
      validateFormats: true,
      validateSchema: false,
      allErrors: true,
    });
    addFormats(ajv);
  }
  const engine = ajv;
  const validate = engine.compile(schema);
  return (value) =>
    validate(value)
      ? { valid: true }
      : { valid: false, message: engine.errorsText(validate.errors) };
}
