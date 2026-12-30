---
"@redmine-ts/sdk": patch
---

The SDK now follows the Redmine OpenAPI spec tags `6.1.7-r3` and `7.0.4-r5`. No operation, input, or returned type changes. Descriptions follow the new specs:

- `projects.archive` says that it archives the project's descendants too. `projects.unarchive` says that it also unarchives the archived ancestors, and that they come back closed when the project has a closed ancestor. `projects.close` and `projects.reopen` get a description, which says that they change the descendants too and need the Close / reopen the project permission.
- `issues.addWatcher` and `watchers.add` say that Redmine skips inactive users and users who cannot view the resource, and `issues.addWatcher` still returns without error then.
- The `CreateMembership` type says that Redmine rolls back a batch with `user_ids` when any membership fails validation, and that `user_id` wins when both are set. The old text said that memberships already created could remain.
- `users.list` says that `name` reads an operator prefix such as `~` or `!` as part of the search text, and that `group_id` replaces any `is_member_of_group` filter in the request or the saved query.
- The role filters `author.role`, `assigned_to_role`, and `user.role` say that they match the role in the record's project, and what each operator means. Unassigned issues match `{not}` and `{none}` on `assigned_to_role`. The nine relation filters on issues, such as `blocked`, drop the word "relation" from their description.
- The text filters say that a `raw` value without an operator matches exactly, and that `|` separates several values. `done_ratio` says that a `raw` value can list several percentages with commas, such as `30,40`.
- `project.status` on issues and time entries says that Redmine ignores it next to one `project_id` without subprojects. `activity_id` on time entries says that a system-wide activity also matches its project-specific overrides.
- `uploads` asks for each token once per request, and says that Redmine skips an entry with a missing token or a description over 255 characters. `issues.create` says that a repeated token can list the same attachment more than once.
- `wiki.get` and `wiki.getStartPage` say to send `version` again after a redirect. The project includes say that an included association with no entries comes back as an empty array. `Issue.journals` says that an update with field changes and a private note records two journals.
