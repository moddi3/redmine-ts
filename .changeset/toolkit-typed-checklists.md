---
"@redmine-ts/toolkit": minor
---

`plugins: ["checklists"]` adds typed support for the RedmineUP Checklists plugin: the `checklists_update` tool, in its own `checklists` group, and `checklist` and `checklist_unavailable` in the first page of `issue_context` and in `readIssue`. `checklists_update` adds, renames, ticks, moves and deletes items in one call, refuses `delete` in `no-delete` before any request, and reports changes the plugin drops. Without `plugins`, the tools list nothing new and send no checklist request. `PLUGINS` and `checkPlugins` are exported, and `noneListed` reads `plugins` from its settings argument.
