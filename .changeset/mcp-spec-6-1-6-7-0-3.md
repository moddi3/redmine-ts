---
"@redmine-ts/mcp": minor
---

Tools follow the Redmine OpenAPI specs `6.1.6-r6` and `7.0.3-r7`.

New tools: `issues_delete_many`, `time_entries_delete_many`, `wiki_get_start_page`, `watchers_add` and `watchers_remove`. The `no-delete` access mode hides and refuses `issues_delete_many`, `time_entries_delete_many` and `watchers_remove`, like every tool that sends `DELETE`. `watchers_add` and `watchers_remove` need the permissions to add and delete watchers in the project, not admin rights.

Input schemas change with the SDK:

- `issues_create` takes `copy_from` and the copy options, and `subject` is optional.
- `issues_delete` takes `todo` and `reassign_to_id`.
- `projects_create` makes `identifier` optional. Redmine still answers 422 without one unless the setting for sequential project identifiers is on.
- `assigned_to_id` takes `"me"`, and on `issues_update` also `""`. On `issues_update`, `null` clears the assignee, and the description now says so.
- Hours take a duration string such as `"1:30"`.
- `issues_add_watcher`, `memberships_create` and `groups_add_user` take `user_ids`, and `user_id` is optional.
- `relations_create` takes an array of ids or a comma-separated string in `issue_to_id`, and `relation_type` is optional.
- `search_list` and `search_list_by_project` make `q` optional. `search_list_by_project` takes `projects` and the `all`, `my_projects` and `bookmarks` scopes.
- `users_create`, `users_update` and `my_account_update` take `mail_notification: "only_my_watches"` and `pref.auto_watch_on: ["issue_assigned_to_me"]`, and their descriptions say both need Redmine 7.0. `pref.warn_on_leaving_unsaved` takes `"0"` or `"1"`, not a boolean.
- `projects_list`, `users_list` and `time_entries_list` take `cf_` filters and `query_id`. `projects_list`, `users_list` and `files_list` take `sort`, and `users_list` takes the `is_member_of_group` filter under `where`, with `{not}`, `{any: true}` and `{none: true}`.
- `news_list` takes `project_id`, `wiki_get` takes `version`, and `queries_list` takes `type`.
- `time_entries_create` and `time_entries_update` accept `null` in `comments`, and `time_entries_update` in `issue_id`. `news_create` and `news_update` accept `null` in `summary`, and `versions_create` and `versions_update` in `description`.

Outputs:

- Journal `notes` can be `null`.
- `news_list` and `news_list_by_project` items have no `attachments` or `comments`, and their `summary` can be `null`.
- Fields that Redmine always sends are required: the journal `user` in `issues_get`, the `author` of news and wiki pages, and `customized_type` in `custom_fields_list`.
- `memberships_list`, `memberships_get` and `memberships_create` carry `group_anonymous` and `group_non_member` when the membership belongs to one of those groups.

Descriptions that the specs wrote for raw Redmine now say what this server returns. Issue journals and changesets and news comments come oldest first whatever the user's `comments_sorting` preference. `query_id` says what each list takes next to it: one `project_id` in `where` on `issues_list` and `time_entries_list`, an empty `where` elsewhere, and on time entries no `from` or `to`, which Redmine ignores there. `search_list` and `search_list_by_project` return `total_count: 0` for a query with no usable tokens, where Redmine sends `null`. `include` is described as a list.

`wiki_get`, `wiki_get_version` and `wiki_delete` no longer repeat the spec's 302 for a title renamed with a redirect, which this MCP server never returns. Their descriptions say what a call gets instead: a `not_acceptable` (406) error from the reads, and a 422 error from `wiki_delete`, which leaves the page in place.

Tool descriptions stay under 1,000 characters. When a description has no room for everything, it keeps, in this order while they fit: the title and the admin note, what the call changes and the version it needs, notes such as the journal an update returns, the spec's own sentences, the result shape, where ids come from, the note on large pages, and the docs link. A spec sentence that only repeats the title is dropped, and so is the spec's "Requires an administrator." on the 14 tools whose description says "Needs an admin key." Because of the first rule, `issues_list` now says that without a saved query or status filter only open issues are returned.
