import { describe } from "vite-plus/test";
import { leavesOutUndefined } from "../undefined-arguments.ts";

describe("Ajv, which runs on Node, Bun and Deno", () => {
  leavesOutUndefined(
    "Invalid input for issues_get: data must have required property 'issue_id'. Nothing was sent.",
  );
});
