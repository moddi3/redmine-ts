---
"@redmine-ts/toolkit": patch
"@redmine-ts/mcp": patch
---

The tools now follow the Redmine OpenAPI spec tags `6.1.7-r3` and `7.0.4-r5`. No tool is added or removed, and no input or output schema changes in type, enum, or requiredness. Descriptions follow the new specs:

- `projects_archive` says that it archives the project's descendants too. `projects_unarchive` says that it also unarchives the archived ancestors, and that they come back closed when the project has a closed ancestor. `projects_close` and `projects_reopen` get a description, which says that they change the descendants too and need the Close / reopen the project permission.
- `issues_add_watcher` and `watchers_add` say that Redmine skips inactive users and users who cannot view the resource.
- `users_list` says that `name` reads an operator prefix such as `~` or `!` as part of the search text, and that `group_id` replaces any `is_member_of_group` filter.
- In the filter table of `where`, the role filters say that they match the role in the record's project, and `project.status` says that Redmine ignores it next to one `project_id` without subprojects. The nine relation filters of `issues_list`, such as `blocked`, drop the word "relation", so the input schema of `issues_list` stays under 5,000 bytes, the limit of Codex.
- The text filters say that a `raw` value without an operator matches exactly. `done_ratio` takes several percentages with commas in `raw`, such as `30,40`. `activity_id` on time entries says that a system-wide activity also matches its project-specific overrides.
- `uploads` on `issues_create`, `issues_update`, `news_create`, `news_update`, and `wiki_update` asks for each token once per request, and says which entries Redmine skips. `wiki_get` and `wiki_get_start_page` say to send `version` again after a redirect.
- The `include` of `projects_list`, `projects_create`, and `projects_get` says that an included association with no entries comes back as an empty array. The `journals` of an issue in the output of `issues_get` says that an update with field changes and a private note records two journals.

The tool listing grows by 2,703 bytes in `full` mode with every tool listed.
