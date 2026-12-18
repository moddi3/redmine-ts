import type { Access, LatestVersion, RedmineVersion } from "@redmine-ts/sdk";

const LISTED: Record<RedmineVersion, Record<Access, number>> = {
  "6.1": { full: 100, "no-delete": 82, "read-only": 47 },
  "7.0": { full: 101, "no-delete": 82, "read-only": 47 },
};

const ADMIN_ONLY: Record<RedmineVersion, Record<Access, number>> = {
  "6.1": { full: 13, "no-delete": 10, "read-only": 3 },
  "7.0": { full: 14, "no-delete": 10, "read-only": 3 },
};

const LATEST: LatestVersion = "7.0";

export function toolCount(access: Access, version: RedmineVersion = LATEST): number {
  return LISTED[version][access];
}

export function adminToolCount(access: Access = "full", version: RedmineVersion = LATEST): number {
  return ADMIN_ONLY[version][access];
}

export function nonAdminToolCount(
  access: Access = "full",
  version: RedmineVersion = LATEST,
): number {
  return toolCount(access, version) - adminToolCount(access, version);
}

export function withUploadLink(count: number, access: Access = "full"): number {
  return access === "read-only" ? count : count + 1;
}
