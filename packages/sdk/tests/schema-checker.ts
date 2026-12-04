import { Ajv2020 } from "ajv/dist/2020.js";
import type { JSONSchemaType, ValidateFunction } from "ajv/dist/2020.js";
import addFormatsModule from "ajv-formats";
import type { JsonSchema } from "../src/catalog.ts";

// ajv-formats is CommonJS with its plugin on `default`.
const addFormats = addFormatsModule.default;

export function createAjv(): Ajv2020 {
  const ajv = new Ajv2020({ strict: true, allowUnionTypes: true, allErrors: true });
  addFormats(ajv);
  return ajv;
}

export function schemaChecker(): (schema: JsonSchema, value: unknown) => Array<string> {
  const ajv = createAjv();
  const compiled = new WeakMap<JsonSchema, ValidateFunction>();
  return (schema, value) => {
    let validate = compiled.get(schema);
    if (!validate) {
      validate = ajv.compile(schema);
      compiled.set(schema, validate);
    }
    if (validate(value)) {
      return [];
    }
    return (validate.errors ?? []).map(
      (e) => `${e.instancePath || "/"} ${e.message ?? e.keyword} ${JSON.stringify(e.params)}`,
    );
  };
}

export function parsed<T>(schema: JSONSchemaType<T>, value: unknown): T {
  const validate = createAjv().compile(schema);
  if (validate(value)) {
    return value;
  }
  throw new Error(`the body does not match its schema: ${JSON.stringify(validate.errors)}`);
}
