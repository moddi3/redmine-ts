---
"@redmine-ts/mcp": minor
---

Tools follow the Redmine OpenAPI specs `6.1.6-r6` and `7.0.3-r7`. New tools: `issues_delete_many`, `time_entries_delete_many`, `wiki_get_start_page`, `watchers_add` and `watchers_remove`. The `no-delete` access mode hides the three delete tools, `watchers_remove` among them, and `watchers_add` and `watchers_remove` need admin rights. Input schemas change with the SDK: `issues_create` takes `copy_from` and the copy options, `issues_add_watcher` and `memberships_create` take `user_ids`, `assigned_to_id` takes `"me"`, and hours take a duration string. Journal `notes` can be `null`. Tool descriptions now stay under 1,000 characters.
