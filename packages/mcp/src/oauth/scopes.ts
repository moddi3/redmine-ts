// Upstream, each scope asks Redmine for the permissions it needs, because Redmine grants only the
// permissions requested.

import { VERSIONS } from "@redmine-ts/sdk";
import type { Access, RedmineVersion } from "@redmine-ts/sdk";
import { allows } from "@redmine-ts/toolkit";
import type { Tier } from "@redmine-ts/toolkit";
import { LEAST_TO_MOST_STRICT } from "../access.ts";

export const SCOPES_LEAST_TO_MOST = ["redmine:read", "redmine:write", "redmine:delete"] as const;

export type Scope = (typeof SCOPES_LEAST_TO_MOST)[number];

const MODE: Readonly<Record<Scope, Access>> = {
  "redmine:read": "read-only",
  "redmine:write": "no-delete",
  "redmine:delete": "full",
};

export function scopesFor(access: Access): Array<Scope> {
  return SCOPES_LEAST_TO_MOST.filter(
    (scope) => LEAST_TO_MOST_STRICT.indexOf(MODE[scope]) >= LEAST_TO_MOST_STRICT.indexOf(access),
  );
}

export function scopesNeeded(tier: Tier): [Scope, ...Array<Scope>] {
  const at = SCOPES_LEAST_TO_MOST.findIndex((scope) => allows(MODE[scope], tier));
  const [least, ...more] = SCOPES_LEAST_TO_MOST;
  return [least, ...more.slice(0, at)];
}

export function accessFor(scopes: ReadonlyArray<string>): Access | undefined {
  const top = SCOPES_LEAST_TO_MOST.findLast((scope) => scopes.includes(scope));
  return top === undefined ? undefined : MODE[top];
}

export function grantedScopes(requested: string | null, access: Access): Array<Scope> | undefined {
  const offered = scopesFor(access);
  const names = scopeNames(requested);
  if (names.length === 0) {
    return offered;
  }
  const top = SCOPES_LEAST_TO_MOST.findLastIndex((scope) => names.includes(scope));
  return top === -1 ? undefined : offered.slice(0, top + 1);
}

export function scopeNames(scope: string | null): Array<string> {
  return scope?.split(" ").filter((name) => name !== "") ?? [];
}

/**
 * Redmine's permission names, by the scope that requests them, as Redmine 6.1 and 7.0 define them in
 * lib/redmine/preparation.rb. Deletes are the delete_ permissions; a few manage_ permissions also
 * delete, so the access mode, not the Redmine scope, is what refuses a delete.
 */
const PERMISSIONS: Readonly<Record<Scope, ReadonlyArray<string>>> = {
  "redmine:read": [
    "view_project",
    "search_project",
    "view_members",
    "view_issues",
    "view_private_notes",
    "view_issue_watchers",
    "view_time_entries",
    "view_news",
    "view_documents",
    "view_files",
    "view_wiki_pages",
    "view_wiki_edits",
    "export_wiki_pages",
    "view_wiki_page_watchers",
    "view_changesets",
    "browse_repository",
    "view_messages",
    "view_message_watchers",
    "view_calendar",
    "view_gantt",
  ],
  "redmine:write": [
    "add_project",
    "edit_project",
    "close_project",
    "select_project_publicity",
    "select_project_modules",
    "manage_members",
    "manage_versions",
    "add_subprojects",
    "manage_public_queries",
    "save_queries",
    "use_webhooks",
    "add_issues",
    "edit_issues",
    "edit_own_issues",
    "copy_issues",
    "manage_issue_relations",
    "manage_subtasks",
    "set_issues_private",
    "set_own_issues_private",
    "add_issue_notes",
    "edit_issue_notes",
    "edit_own_issue_notes",
    "set_notes_private",
    "add_issue_watchers",
    "import_issues",
    "manage_categories",
    "log_time",
    "edit_time_entries",
    "edit_own_time_entries",
    "manage_project_activities",
    "log_time_for_other_users",
    "import_time_entries",
    "manage_news",
    "comment_news",
    "add_documents",
    "edit_documents",
    "manage_files",
    "edit_wiki_pages",
    "rename_wiki_pages",
    "add_wiki_page_watchers",
    "protect_wiki_pages",
    "manage_wiki",
    "commit_access",
    "manage_related_issues",
    "manage_repository",
    "add_messages",
    "edit_messages",
    "edit_own_messages",
    "add_message_watchers",
    "manage_boards",
  ],
  "redmine:delete": [
    "delete_project",
    "delete_issues",
    "delete_issue_watchers",
    "delete_documents",
    "delete_wiki_pages",
    "delete_wiki_pages_attachments",
    "delete_wiki_page_watchers",
    "delete_messages",
    "delete_own_messages",
    "delete_message_watchers",
  ],
};

/** Permissions a Redmine before 7.0 does not know; asking it for one fails the whole sign-in. */
const SINCE_7_0 = new Set(["use_webhooks"]);

export function redmineScope(
  scopes: ReadonlyArray<Scope>,
  version: RedmineVersion | undefined,
): string {
  const has7 = version !== undefined && VERSIONS.indexOf(version) >= VERSIONS.indexOf("7.0");
  return scopes
    .flatMap((scope) => PERMISSIONS[scope])
    .filter((permission) => has7 || !SINCE_7_0.has(permission))
    .join(" ");
}
