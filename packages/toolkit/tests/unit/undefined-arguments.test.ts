import { describe } from "vite-plus/test";
import { compile } from "../../src/validator/ajv.ts";
import { leavesOutUndefined } from "../undefined-arguments.ts";

describe("Ajv, which runs on Node, Bun and Deno", () => {
  leavesOutUndefined(
    compile,
    "Invalid input for issues_get: data must have required property 'issue_id'. Nothing was sent.",
    "Invalid input for issues_get: data/include/0 must be string, data/include/0 must be equal to one of the allowed values. Nothing was sent.",
    "Invalid input for issues_get: data/include/1 must be string, data/include/1 must be equal to one of the allowed values. Nothing was sent.",
    true,
  );
});
