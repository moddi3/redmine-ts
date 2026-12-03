// Redmine honours X-Redmine-Switch-User only for an admin key. For any other key it ignores the header
// and runs the request as the key's own user, so a write is silently misattributed.

import { isRecord } from "./util.ts";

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
