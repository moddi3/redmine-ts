import type { Access, LatestVersion, RedmineVersion } from "@redmine-ts/sdk";

/** How many tools a server lists to an admin key, by declared version and access mode. A spec update changes them here and in no test. */
const LISTED: Record<RedmineVersion, Record<Access, number>> = {
  "6.1": { full: 97, "no-delete": 79, "read-only": 45 },
  "7.0": { full: 98, "no-delete": 79, "read-only": 45 },
};

/** How many of a full server's tools need an admin key, and so are hidden from a key that is not an admin's. */
const ADMIN_ONLY: Record<RedmineVersion, number> = { "6.1": 13, "7.0": 14 };

const LATEST: LatestVersion = "7.0";

export function toolCount(access: Access, version: RedmineVersion = LATEST): number {
  return LISTED[version][access];
}

export function adminToolCount(version: RedmineVersion = LATEST): number {
  return ADMIN_ONLY[version];
}

/** What a full server lists to a key that is not an admin's. */
export function nonAdminToolCount(version: RedmineVersion = LATEST): number {
  return toolCount("full", version) - adminToolCount(version);
}
