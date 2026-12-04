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
    const result = validator.validate(value);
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

const each = (
  schemas: Readonly<Record<string, Schema>> | undefined,
): Record<string, CfSchema> | undefined =>
  schemas === undefined
    ? undefined
    : Object.fromEntries(Object.entries(schemas).map(([key, inner]) => [key, copy(inner)]));

/** The validator writes the ids it resolves into the schema, so it gets a copy of its own. */
function copy(schema: Schema): CfSchema {
  const {
    additionalProperties,
    anyOf,
    enum: values,
    items,
    patternProperties,
    prefixItems,
    properties,
    required,
    type,
    ...rest
  } = schema;
  return {
    ...rest,
    ...(type === undefined ? {} : { type: typeof type === "string" ? type : [...type] }),
    ...(values === undefined ? {} : { enum: [...values] }),
    ...(required === undefined ? {} : { required: [...required] }),
    ...(properties === undefined ? {} : { properties: each(properties) }),
    ...(patternProperties === undefined ? {} : { patternProperties: each(patternProperties) }),
    ...(additionalProperties === undefined
      ? {}
      : {
          additionalProperties:
            typeof additionalProperties === "boolean"
              ? additionalProperties
              : copy(additionalProperties),
        }),
    ...(items === undefined ? {} : { items: copy(items) }),
    ...(prefixItems === undefined ? {} : { prefixItems: prefixItems.map(copy) }),
    ...(anyOf === undefined ? {} : { anyOf: anyOf.map(copy) }),
  };
}
