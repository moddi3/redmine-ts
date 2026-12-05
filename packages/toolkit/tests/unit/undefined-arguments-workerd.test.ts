import { describe, vi } from "vite-plus/test";
import { leavesOutUndefined } from "../undefined-arguments.ts";

vi.mock("#validator", () => import("../../src/validator/cfworker.ts"));

describe("@cfworker/json-schema, which runs on Cloudflare Workers and in browsers", () => {
  leavesOutUndefined(
    'Invalid input for issues_get: #: Instance does not have required property "issue_id". Nothing was sent.',
  );
});
