// Redmine honours X-Redmine-Switch-User only for an admin key. For any other key it ignores the header
// and runs the request as the key's own user, so a write is silently misattributed.

import { VERSIONS } from "../generated/versions.ts";
import type { AnyOp } from "./op.ts";
import { isRecord } from "./util.ts";

export const currentUserOp: AnyOp = {
  id: "getCurrentUser",
  method: "GET",
  path: "users/current.json",
  pathParams: [],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "item", unwrap: "user" },
  includes: [],
  since: VERSIONS[0],
  until: null,
  safety: "read",
  stability: "stable",
};

export interface AdminGuard {
  isAdmin(): Promise<boolean>;
}

export function createAdminGuard(fetchCurrentUser: () => Promise<unknown>): AdminGuard {
  let verdict: Promise<boolean> | undefined;
  return {
    isAdmin() {
      verdict ??= fetchCurrentUser().then(
        (user) => isRecord(user) && user.admin === true,
        (error: unknown) => {
          verdict = undefined;
          throw error;
        },
      );
      return verdict;
    },
  };
}
