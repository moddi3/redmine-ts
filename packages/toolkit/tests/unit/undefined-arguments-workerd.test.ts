import { describe, vi } from "vite-plus/test";
import { leavesOutUndefined } from "../undefined-arguments.ts";

vi.mock("#validator", () => import("../../src/validator/cfworker.ts"));

describe("@cfworker/json-schema, which runs on Cloudflare Workers and in browsers", () => {
  leavesOutUndefined(
    'Invalid input for issues_get: #: Instance does not have required property "issue_id". Nothing was sent.',
    'Invalid input for issues_get: #: Property "include" does not match schema.; #/include: Items did not match schema.; #/include/0: Instance type "array" is invalid. Expected "string".; #/include/0: Instance does not match any of ["children","attachments","relations","changesets","journals","watchers","allowed_statuses"]. Nothing was sent.',
    'Invalid input for issues_get: #: Property "include" does not match schema.; #/include: Items did not match schema.; #/include/1: Instance type "array" is invalid. Expected "string".; #/include/1: Instance does not match any of ["children","attachments","relations","changesets","journals","watchers","allowed_statuses"]. Nothing was sent.',
    false,
  );
});
