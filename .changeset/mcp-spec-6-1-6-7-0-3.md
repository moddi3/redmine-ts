---
"@redmine-ts/mcp": minor
---

Tools follow the Redmine OpenAPI specs `6.1.6-r6` and `7.0.3-r7`.

New tools: `issues_delete_many`, `time_entries_delete_many`, `wiki_get_start_page`, `watchers_add` and `watchers_remove`. The `no-delete` access mode hides and refuses `issues_delete_many`, `time_entries_delete_many` and `watchers_remove`, like every tool that sends `DELETE`. `watchers_add` and `watchers_remove` need the permissions to add and delete watchers in the project, not admin rights.

Input schemas change with the SDK:

- `issues_create` takes `copy_from` and the copy options, and `subject` is optional.
- `issues_delete` takes `todo` and `reassign_to_id`.
- `assigned_to_id` takes `"me"`, and on `issues_update` also `""`. On `issues_update`, `null` clears the assignee, and the description now says so.
- Hours take a duration string such as `"1:30"`.
- `issues_add_watcher`, `memberships_create` and `groups_add_user` take `user_ids`.
- `relations_create` takes an array of ids in `issue_to_id`, and `relation_type` is optional.
- `search_list` and `search_list_by_project` make `q` optional.
- `users_create`, `users_update` and `my_account_update` take `mail_notification: "only_my_watches"` and `pref.auto_watch_on: ["issue_assigned_to_me"]`, and their descriptions say both need Redmine 7.0. `pref.warn_on_leaving_unsaved` takes `"0"` or `"1"`, not a boolean.
- `projects_list`, `users_list` and `time_entries_list` take `cf_` filters and `query_id`.

Outputs: journal `notes` can be `null`, and `news_list` and `news_list_by_project` items have no `attachments` or `comments`.

Tool descriptions stay under 1,000 characters. When a description has no room for everything, it keeps, in this order while they fit: the title and the admin note, what the call changes and the version it needs, notes such as the journal an update returns, the spec's own sentences, the result shape, where ids come from, the note on large pages, and the docs link. A spec sentence that only repeats the title is dropped, so `issues_list` now says that without a saved query or status filter only open issues are returned.
