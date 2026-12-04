// Redmine honours X-Redmine-Switch-User only for an admin key. For any other key it ignores the header
// and runs the request as the key's own user, so a write is silently misattributed.

export interface AdminGuard {
  isAdmin(): Promise<boolean>;
}

export function createAdminGuard(checkAdmin: () => Promise<boolean>): AdminGuard {
  let verdict: Promise<boolean> | undefined;
  return {
    isAdmin() {
      verdict ??= checkAdmin().catch((error: unknown) => {
        verdict = undefined;
        throw error;
      });
      return verdict;
    },
  };
}
