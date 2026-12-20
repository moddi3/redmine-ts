import type { Schema } from "../tools.ts";

export type Validate = (value: unknown) => { valid: true } | { valid: false; message: string };

export type Compile = (schema: Schema) => Validate;
