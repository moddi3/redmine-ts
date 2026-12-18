import type { Access, LatestVersion, RedmineVersion } from "@redmine-ts/sdk";

const LISTED: Record<RedmineVersion, Record<Access, number>> = {
  "6.1": { full: 99, "no-delete": 81, "read-only": 46 },
  "7.0": { full: 100, "no-delete": 81, "read-only": 46 },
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

/** A handler with an https publicUrl lists attachments_upload_link too, in every mode that writes. */
export function withUploadLink(count: number, access: Access = "full"): number {
  return access === "read-only" ? count : count + 1;
}
