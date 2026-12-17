---
"@redmine-ts/mcp": minor
---

The tools now follow the Redmine OpenAPI spec tags `6.1.7-r2` and `7.0.4-r4`.

- `issues_create`, `projects_create`, `users_create`, `groups_create`, and `wiki_update` take `include`, so the new record comes back with its attachments, watchers, trackers, enabled modules, groups, or users.
- `issues_create` returns the full issue, and its output schema lists the fields an included association adds.
- A custom field value in a create or update can be `{ "token": "..." }`, an upload token from `attachments_upload`, for a file custom field.
- Descriptions follow the new specs. The `query_id` description is shorter and says that a project's saved query needs `where.project_id`. `time_entries_list` says on `from` and `to` that Redmine ignores them next to `query_id`, and `issues_update` says that `null` and `""` both clear `assigned_to_id`.
