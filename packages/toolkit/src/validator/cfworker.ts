import { Validator } from "@cfworker/json-schema";
import type { Schema as CfSchema } from "@cfworker/json-schema";
import type { Schema } from "../tools.ts";
import type { Validate } from "./validate.ts";

/**
 * @cfworker/json-schema as `@modelcontextprotocol/server` sets it up on Cloudflare Workers and in
 * browsers, where Ajv cannot compile code, so a refusal reads the same.
 */
export function compile(schema: Schema): Validate {
  const validator = new Validator(copy(schema), "2020-12", true);
  return (value) => {
    let result: ReturnType<Validator["validate"]>;
    try {
      result = validator.validate(value);
    } catch (error) {
      return { valid: false, message: error instanceof Error ? error.message : String(error) };
    }
    return result.valid
      ? { valid: true }
      : {
          valid: false,
          message: result.errors
            .map((error) => `${error.instanceLocation}: ${error.error}`)
            .join("; "),
        };
  };
}

const isSchema = (value: unknown): value is CfSchema =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The validator writes the ids it resolves into its schema, and the tool schemas are shared, so it gets a deep copy. */
function copy(schema: Schema): CfSchema {
  const own = structuredClone<unknown>(schema);
  if (!isSchema(own)) {
    throw new TypeError("A tool schema is not an object");
  }
  return own;
}
