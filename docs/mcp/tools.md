# MCP tools

The server lists eleven hand-written workflow tools for the common jobs, or twelve with a files directory or upload links, and one generated tool for each SDK method. The [plugins setting](#plugin-tools) adds typed tools for a Redmine plugin. A deployment can [list fewer by group](#choose-tools-by-group). This page covers which tools a server lists, how to filter and page a list, and what a tool returns. [Workflow tools in detail](workflow-tools.md) covers how `issue_context`, `text_edit`, `reference_data`, `people_find`, `issues_propose_update`, `issues_apply_update`, and the file tools work.

## Workflow tools

Eleven hand-written tools, twelve with a files directory or upload links, cover what an agent does most in fewer calls than the generated tools need. `tools/list` returns them first. They share the generated tools' validation, error results, and warning on user-written text.

| Tool                                                                                     | Kind  | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------------------------------------------------------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`issue_context`](workflow-tools.md#read-an-issue-with-issue_context)                    | read  | One issue with everything an agent needs to work on it: the full description, the statuses it can move to, relations read from this issue (`{relation: "blocked by", issue_id: 12}`), subtasks with their status, the newest attachments, watchers, and the newest journals as readable changes. On the first page, it returns every attachment while the whole result fits the [result budget](#result-size). Over the budget, it cuts the attachments to the newest in a quarter of it, and returns as many journals as fit in the rest, with a cursor to the older ones. With `notes_only: true`, it returns only the journals with notes.                                                                                   |
| [`text_read`](#page-a-text-with-text_read)                                               | read  | Reads a long text in ranges that fit the [result budget](#result-size): a wiki page, a description, a journal's notes, one journal as Markdown, or a text attachment. It takes the `uri` of a `<field>_range` that another tool returned, or a URI of the [resource templates](#resource-templates), and pages from `offset`. With `from_end: true`, it returns the last part, for a log whose error is at the end. With `hash`, it refuses with kind `text_changed` when the text changed since.                                                                                                                                                                                                                               |
| [`text_edit`](workflow-tools.md#edit-a-long-text-with-text_edit)                         | write | Changes part of a description, a journal's notes or a wiki page by old and new text, so the agent sends only what changes. It takes the `hash` its read gave and refuses with kind `text_changed` when the text changed since. Each edit's `old` must occur exactly `count` times, 1 by default, or it refuses with `edit_not_found`, `edit_ambiguous` or `edit_count_mismatch`. The edits apply all or none.                                                                                                                                                                                                                                                                                                                   |
| [`reference_data`](workflow-tools.md#map-names-to-ids-with-reference_data)               | read  | Statuses, trackers, priorities, time entry activities, the current user, and custom field definitions for an admin key. With `project_id`, it adds the project's trackers, categories, open versions, members with roles, issue custom fields, and modules. Members come whole while they fit the [result budget](#result-size) beside the rest, and as a count otherwise.                                                                                                                                                                                                                                                                                                                                                      |
| [`people_find`](workflow-tools.md#find-people)                                           | read  | Finds people by name among a project's members, or on an issue and in its project. Returns each person's id, name, and login for an `@login` mention. Works with any key, unlike `users_list`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `issues_propose_update`                                                                  | read  | Takes an issue update by names: status, tracker, priority, assignee, target version, category, and custom fields. Returns the diff, the person picked for each user field, the refusals, and the ids that `issues_update` takes. Checks the status against the workflow. Writes nothing. [Propose an issue update by name](workflow-tools.md#propose-an-issue-update-by-name) has the rules.                                                                                                                                                                                                                                                                                                                                    |
| `issues_apply_update`                                                                    | write | Writes an issue update by names, with the same input and checks as `issues_propose_update` plus `subject` and `notes`. A refusal is an error that lists every refused name with its candidates or allowed values, and nothing is written. Otherwise it sends one update, reads the issue back, and returns the changes Redmine applied, the ones and the notes it dropped, the picks, and the journal that holds the notes. `ok` is `false` when Redmine applied none of it. [Apply an issue update by name](workflow-tools.md#apply-an-issue-update-by-name) has the details.                                                                                                                                                  |
| `issues_transition`                                                                      | write | Changes the status by id or by name, after it checks the workflow. A refusal lists the allowed statuses by id and name. With `notes`, it returns the journal that holds the notes, as `issues_update` does.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| [`attachments_upload`](workflow-tools.md#attach-and-save-files)                          | write | Uploads 1 to 20 files, each from `content_text`, `content_base64`, or, with a files directory, `path`, which may also be an absolute path in a [read directory](workflow-tools.md#read-files-from-other-directories). Returns one reference per file, in order, to pass in `uploads` of `issues_create`, `issues_update`, `news_create`, `news_update`, or `wiki_update`. Each file can be at most 5 MB, Redmine's default limit. Over HTTP, a `content_text` near 5 MB can exceed the request limit once JSON escapes its line breaks, quotes, and control characters. Send such a file as `content_base64`. The description also says how to [show an image in notes](workflow-tools.md#attach-and-save-files).               |
| [`attachments_upload_link`](workflow-tools.md#send-a-file-over-http-with-an-upload-link) | write | Returns one-time links that send 1 to 20 local files to Redmine with curl, so their bytes stay out of the conversation. Each upload answers the reference that `attachments_upload` returns. Listed only over HTTP with an https public URL, or an http one on localhost.                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `attachments_download`                                                                   | read  | Returns an image up to 1 MB as image content, a text file up to 5 MiB as text, or a thumbnail. A text over the [result budget](#result-size) comes in [ranges](#read-long-text-in-ranges). Any other file returns its metadata and a note.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `raw_request`                                                                            | read  | Sends one request to any REST path, for plugin endpoints and fields the typed tools miss. Every access mode lists it. The access mode decides which methods it sends, and its hints and description say so. A response over the [result budget](#result-size) comes in ranges, and `response_offset` pages a `GET` response. Its `body` schema lists the six JSON types, because Claude Code 2.1.212 sends an argument with no type as a JSON string ([anthropics/claude-code#82652](https://github.com/anthropics/claude-code/issues/82652)). With an untyped `body`, an object would reach Redmine as text. [Plugin recipes](plugins.md) give calls for additional_tags, DMSF, and RedmineUP Agile, Checklists, and Helpdesk. |

## Plugin tools

`REDMINE_MCP_PLUGINS`, `--plugins`, or the `plugins` option names the Redmine plugins the server adds tools for. Without it, the server lists none of these tools and sends no plugin request. [Turn on a plugin's tools](plugins.md#turn-on-typed-support-with-the-plugins-setting) says why this is a setting and not a tool group.

| Tool                                                                            | Plugin       | Kind  | What it does                                                                                                                                                                                              |
| ------------------------------------------------------------------------------- | ------------ | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`checklists_update`](plugins.md#change-checklist-items-with-checklists_update) | `checklists` | write | Adds, renames, ticks, unticks, moves, and deletes the items of an issue's RedmineUP Checklists checklist in one call, and returns the whole list. The setting also adds the checklist to `issue_context`. |

## Generated tools

Each tool takes its name from the SDK method it calls, as `<resource>_<verb>` in snake case. `rm.issues.list` becomes `issues_list`, `rm.timeEntries.create` becomes `time_entries_create`, and `rm.issues.addWatcher` becomes `issues_add_watcher`. `tools/list` returns them in the SDK's catalog order, so the order is the same on every start.

Every tool has a `title` and all four hints, set from its HTTP method:

| Method           | `readOnlyHint` | `destructiveHint` | `idempotentHint` | `openWorldHint` |
| ---------------- | -------------- | ----------------- | ---------------- | --------------- |
| `GET`            | `true`         | `false`           | `true`           | `false`         |
| `POST`           | `false`        | `false`           | `false`          | `false`         |
| `PUT` or `PATCH` | `false`        | `true`            | `true`           | `false`         |
| `DELETE`         | `false`        | `true`            | `true`           | `false`         |

An update counts as destructive because it overwrites data that exists. `openWorldHint` is `false` because the tools reach only your Redmine instance.

Inputs take ids, not names. `reference_data` maps the common names to ids in one call. For an issue update, `issues_propose_update` takes the names and returns the ids, and `issues_apply_update` writes them. A tool's description also names where to find each id it takes. For `user_id`, the description names `people_find`, which finds only a project's members and an issue's people. Where `people_find` cannot find the user, the description names `users_list`. That is the case on the tools that need an admin key, and on `memberships_create`, which adds someone who is not a member yet.

## Which tools the server lists

Four settings decide which tools `tools/list` returns: the [tools setting](#choose-tools-by-group), the access mode, the declared Redmine version, and whether the key belongs to an admin. A files directory adds `attachments_save`, and the [plugins setting](#plugin-tools) adds the plugin tools. Over OAuth, a request uses the stricter of the server's mode and the mode of the token's [scope](authentication.md#scopes-and-access-modes).

The counts on this page are for an admin's key, Redmine 7.0 or no declared version, no files directory, and no plugins.

Wherever the server lists `issue_context` and `reference_data`, they carry `_meta["anthropic/alwaysLoad"]`, so Claude Code loads them without a tool search. [Choose which tools Claude Code loads upfront](clients.md#choose-which-tools-claude-code-loads-upfront) describes the key and the client's settings.

### Access modes

The access mode decides which tools the server lists and which requests the SDK sends. When you set the mode in more than one way, such as `REDMINE_MCP_ACCESS=no-delete` and `--read-only`, the strictest one wins.

| Mode        | Lists                                                   | Sends                          |
| ----------- | ------------------------------------------------------- | ------------------------------ |
| `full`      | All 102 tools.                                          | Every method.                  |
| `no-delete` | 83 tools. The `DELETE` tools are gone.                  | `GET`, `POST`, `PUT`, `PATCH`. |
| `read-only` | 47 tools, the reads and `raw_request` limited to `GET`. | `GET` only.                    |

With `REDMINE_MCP_FILES_DIR` set, each mode lists one more tool, [`attachments_save`](workflow-tools.md#attach-and-save-files). Over HTTP with an https public URL, or an http one on localhost, `full` and `no-delete` list one more tool, [`attachments_upload_link`](workflow-tools.md#send-a-file-over-http-with-an-upload-link). With `REDMINE_MCP_PLUGINS=checklists`, `full` and `no-delete` list one more tool, `checklists_update`. In `no-delete`, it refuses `delete` before it sends anything.

A client can still call a tool the mode hides, for example from a tool list it cached earlier. The server then answers with an error that names the mode, and the SDK sends nothing to Redmine.

`no-delete` also refuses an update that would make Redmine delete records:

- Blank `notes` on `journals_update`.
- `deleted_attachment_ids` on `issues_update` or `wiki_update`.
- `memberships_update` with `role_ids` that name none of the membership's current roles.
- A `raw_request` whose body or query has `_destroy` inside a field that ends in `_attributes`, at any depth and on any route. Rails then deletes that nested record, such as a [RedmineUP Checklists](plugins.md#manage-checklist-items-with-redmineup-checklists) item. `true`, `1`, `"1"`, and `"true"` delete. `false`, `0`, `"0"`, `"f"`, `"F"`, `"false"`, `"FALSE"`, `"off"`, `"OFF"`, `null`, and `""` keep the record, so the request goes out.

To check `role_ids`, the server reads the membership first. The error says what Redmine would delete, and for a membership it says how to swap roles in two updates. The SDK checks the request it is about to send, so it refuses a `raw_request` to those routes too. Other than through `_destroy`, the SDK does not know a plugin endpoint that deletes on a `POST`, `PUT`, or `PATCH`, so `raw_request` sends that request.

The mode limits what the server does, not what the API key can do. [What limits the agent](security.md#what-limits-the-agent) explains how the mode and Redmine's permissions add up.

### Version handling

Redmine does not report its version over the API, so you declare it with `REDMINE_VERSION`. With a declared version, the server hides tools the version lacks. On `6.1`, the server hides `groups_remove_users`, which Redmine added in 7.0, so a 6.1 server lists 101 tools in `full` mode. A call to a hidden tool returns an error that names the version the tool needs.

Without `REDMINE_VERSION`, the server lists every tool. A tool newer than your Redmine then fails with a 404, and the error says that your Redmine may be older than the operation.

### Tools that need an admin key

In Redmine 6.1 and 7.0, the actions behind these tools run `require_admin` first, so Redmine answers 403 to every key but an admin's: `users_list`, `users_create`, `users_update`, `users_delete`, `groups_list`, `groups_create`, `groups_update`, `groups_delete`, `groups_add_user`, `groups_remove_user`, `groups_remove_users`, `custom_fields_list`, `projects_archive`, and `projects_unarchive`. Their descriptions say "Needs an admin key". A 403 error from one of them says that the tool needs an admin key or that the REST API is disabled. The error names both causes because Redmine answers 403 to every key, an admin's too, when the REST API is disabled. When another tool works without an admin key, the description and the error both name it:

- `users_list`: `people_find`, or `memberships_list` and then `users_get`.
- `users_update`: `my_account_update`, for the key's own account.
- `groups_list`: `memberships_list` for the groups in a project, and `groups_get` for one group.
- `custom_fields_list`: `reference_data` with `project_id`, for the project's issue custom fields.

When the key's user is not an admin, the server leaves these tools out of `tools/list`, and leaves the sentence about them out of its instructions. A hidden tool still answers a call, with Redmine's 403. The server learns whose key it holds in these ways:

- Over stdio, it asks Redmine with one `GET /users/current.json` when it starts.
- Over HTTP with the key header, it asks once for each `initialize`, `server/discover`, and `tools/list` request. A tool call adds no request.
- An API key sign-in through OAuth records the answer of the key check in the grant. A refresh keeps it, so a change of admin rights shows after the next sign-in.
- After a sign-in through a Redmine OAuth application, the server never lists them, because Redmine answers 403 to them even for an admin. The server never asks Redmine for the `admin` scope. Use an admin's key in the header for that work.

When Redmine does not answer or refuses the key, the server lists every tool. It also lists every tool for a token issued before version 0.6.

### Listing size

On 2026-12-18, `vp run listing-size` in `packages/mcp` measured `tools/list` with the version declared as 7.0, the admin tools listed, no files directory, and upload links on, as an HTTP server with an https public URL lists them. Without upload links, the listing drops `attachments_upload_link` and one sentence of `attachments_upload`, 2,080 bytes in `full` mode. It runs no Redmine. The sizes are bytes of JSON. The plugins setting is off by default, so the rows without plugins are the default listing. `checklists` adds `checklists_update` and the checklist fields of `issue_context`'s output schema.

| Tools setting                  | Plugins      | Access    | Tools |   Total | Output schemas | Input schemas | Descriptions |
| ------------------------------ | ------------ | --------- | ----: | ------: | -------------: | ------------: | -----------: |
| (every tool)                   | (none)       | full      |   103 | 308,601 |        139,585 |       104,384 |       40,590 |
| (every tool)                   | (none)       | no-delete |    84 | 291,440 |        136,621 |        98,621 |       36,634 |
| (every tool)                   | (none)       | read-only |    47 | 180,207 |         99,270 |        46,550 |       23,415 |
| `workflow`                     | (none)       | full      |    12 |  67,811 |         43,552 |        10,883 |       10,431 |
| `workflow`                     | (none)       | no-delete |    12 |  67,913 |         43,552 |        10,883 |       10,533 |
| `workflow`                     | (none)       | read-only |     7 |  46,161 |         31,763 |         6,364 |        6,272 |
| `issues,time_entries`          | (none)       | full      |    15 |  65,849 |         31,366 |        24,103 |        6,947 |
| `issues,time_entries`          | (none)       | no-delete |    10 |  60,577 |         30,586 |        21,878 |        5,845 |
| `issues,time_entries`          | (none)       | read-only |     5 |  33,568 |         18,868 |        10,410 |        3,168 |
| `workflow,issues,time_entries` | (none)       | full      |    26 | 130,676 |         73,682 |        34,360 |       16,482 |
| `workflow,issues,time_entries` | (none)       | no-delete |    21 | 125,506 |         72,902 |        32,135 |       15,482 |
| `workflow,issues,time_entries` | (none)       | read-only |    11 |  76,745 |         49,395 |        16,148 |        8,544 |
| (every tool)                   | `checklists` | full      |   104 | 312,829 |        140,938 |       106,232 |       41,361 |
| (every tool)                   | `checklists` | no-delete |    85 | 295,688 |        137,974 |       100,469 |       37,425 |
| (every tool)                   | `checklists` | read-only |    47 | 180,883 |         99,895 |        46,550 |       23,466 |
| `workflow,checklists`          | `checklists` | full      |    13 |  72,039 |         44,905 |        12,731 |       11,202 |
| `workflow,checklists`          | `checklists` | no-delete |    13 |  72,161 |         44,905 |        12,731 |       11,324 |
| `workflow,checklists`          | `checklists` | read-only |     7 |  46,837 |         32,388 |         6,364 |        6,323 |

### Choose tools by group

`REDMINE_MCP_TOOLS`, `--tools`, or the `tools` option when you [embed the server](embedding.md) names the groups and tools the server lists, such as `REDMINE_MCP_TOOLS=workflow,issues,time_entries`. A client that loads every tool's schema in each session then loads fewer, as [Listing size](#listing-size) shows. Without the setting, the server lists every tool.

- The setting only removes tools. The access mode, the declared version, and the admin check still apply to the tools it names. `REDMINE_MCP_TOOLS=issues` with `read-only` lists `issues_list`, `issues_get` and `text_read`, by the next rule.
- A tool name selects one tool, so `workflow,issues_get` lists the workflow tools and `issues_get`.
- `text_read` comes with any listed tool that can return a [range](#read-long-text-in-ranges): `issues_get`, `wiki_get`, `wiki_get_version`, `wiki_get_start_page`, `issue_context` and `attachments_download`. So `REDMINE_MCP_TOOLS=issues_get` lists `issues_get` and `text_read`, and so does `wiki` with the wiki tools, while `time_entries` lists no `text_read`. The server adds it after the access mode and the selection apply, so when `--tools` and `REDMINE_MCP_TOOLS` are both set, it adds `text_read` when the tools that both select hold one of those tools. `text_read` is a read tool, so every access mode keeps it.
- When `--tools` and `REDMINE_MCP_TOOLS` are both set, the server lists only the tools that both select.
- An unknown name stops the server at startup, and the message lists the groups. For a name that starts with a group, such as `issues_lst`, it also lists the tools of that group. The `tools` option throws a `TypeError` instead.
- A selection that the access mode or the declared version leaves empty also stops the server at startup, such as `issues_delete` with `read-only`, and so does `attachments_save` without a files directory. `createRedmineMcpHandler` throws a `TypeError` for it. The admin check does not, because it depends on each key.
- A call to a tool that the setting leaves out returns an error result that names the setting and the tool's group, and the server sends nothing to Redmine. Its JSON has the kind `not_listed`.
- The server leaves out of its instructions each sentence that names a tool it does not list, and the paragraph on paging when it lists no list tool. Tool descriptions stay the same, so `issue_context` still names `issues_get`.
- The `checklists` group holds the plugin tools of the `checklists` plugin. The tools setting filters them like any group, but never lists them without the [plugins setting](#plugin-tools). A selection that names only `checklists` without that setting stops the server at startup.
- `raw_request` is listed only when the setting names `workflow` or `raw_request`. It reaches every REST path, plugins included, so it covers the operations the chosen groups leave out. Keep it unless the agent must stay with the typed tools. [Safety checklist](security.md#safety-checklist) says what it can reach.

The `workflow` group holds the hand-written tools, `issues_transition` and the attachment file tools included. The `checklists` group holds `checklists_update`. Each other group is an SDK namespace in snake case, with the generated tools of that namespace:

| Group              | Tools                                                                                                                                                                                                                                                       |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `workflow`         | `issue_context`, `text_read`, `text_edit`, `reference_data`, `people_find`, `issues_transition`, `issues_propose_update`, `issues_apply_update`, `attachments_upload`, `attachments_upload_link`, `attachments_download`, `attachments_save`, `raw_request` |
| `issues`           | `issues_list`, `issues_create`, `issues_delete_many`, `issues_get`, `issues_update`, `issues_delete`, `issues_add_watcher`, `issues_remove_watcher`                                                                                                         |
| `projects`         | `projects_list`, `projects_create`, `projects_get`, `projects_update`, `projects_delete`, `projects_archive`, `projects_unarchive`, `projects_close`, `projects_reopen`                                                                                     |
| `memberships`      | `memberships_list`, `memberships_create`, `memberships_get`, `memberships_update`, `memberships_delete`                                                                                                                                                     |
| `users`            | `users_list`, `users_create`, `users_get`, `users_update`, `users_delete`, `users_current`                                                                                                                                                                  |
| `time_entries`     | `time_entries_list`, `time_entries_create`, `time_entries_get`, `time_entries_update`, `time_entries_delete`, `time_entries_delete_many`                                                                                                                    |
| `news`             | `news_list`, `news_get`, `news_update`, `news_delete`, `news_list_by_project`, `news_create`                                                                                                                                                                |
| `relations`        | `relations_list`, `relations_create`, `relations_get`, `relations_delete`                                                                                                                                                                                   |
| `versions`         | `versions_list`, `versions_create`, `versions_get`, `versions_update`, `versions_delete`                                                                                                                                                                    |
| `wiki`             | `wiki_list`, `wiki_get`, `wiki_update`, `wiki_delete`, `wiki_get_version`, `wiki_get_start_page`                                                                                                                                                            |
| `queries`          | `queries_list`                                                                                                                                                                                                                                              |
| `attachments`      | `attachments_get`, `attachments_update`, `attachments_delete`                                                                                                                                                                                               |
| `issue_statuses`   | `issue_statuses_list`                                                                                                                                                                                                                                       |
| `trackers`         | `trackers_list`                                                                                                                                                                                                                                             |
| `issue_categories` | `issue_categories_list`, `issue_categories_create`, `issue_categories_get`, `issue_categories_update`, `issue_categories_delete`                                                                                                                            |
| `enumerations`     | `enumerations_list_issue_priorities`, `enumerations_list_time_entry_activities`, `enumerations_list_document_categories`                                                                                                                                    |
| `roles`            | `roles_list`, `roles_get`                                                                                                                                                                                                                                   |
| `groups`           | `groups_list`, `groups_create`, `groups_get`, `groups_update`, `groups_delete`, `groups_add_user`, `groups_remove_users`, `groups_remove_user`                                                                                                              |
| `custom_fields`    | `custom_fields_list`                                                                                                                                                                                                                                        |
| `search`           | `search_list`, `search_list_by_project`                                                                                                                                                                                                                     |
| `files`            | `files_list`, `files_create`                                                                                                                                                                                                                                |
| `my_account`       | `my_account_get`, `my_account_update`                                                                                                                                                                                                                       |
| `journals`         | `journals_update`                                                                                                                                                                                                                                           |
| `repositories`     | `repositories_add_related_issue`, `repositories_remove_related_issue`                                                                                                                                                                                       |
| `watchers`         | `watchers_add`, `watchers_remove`                                                                                                                                                                                                                           |
| `checklists`       | `checklists_update`                                                                                                                                                                                                                                         |

### How long a client may keep the list

To a client on the 2026-07-28 protocol, `tools/list` and `resources/templates/list` answer with `ttlMs: 300000` and `cacheScope: "private"`. The client may reuse either list for 5 minutes, for the credential that fetched it only. A shared gateway must not give the list to another credential, because the access mode, the declared Redmine version, and the key's admin rights decide what it holds. A client on a 2025 revision gets neither field, because those revisions define none.

One server object never changes its list. The list for one credential can still change between requests when an admin grants or removes admin rights, or when the deployment restarts with another access mode, Redmine version, or tools setting. Over HTTP with the key header, it also changes when Redmine does not answer the key check. That `tools/list` lists every tool, as [Tools that need an admin key](#tools-that-need-an-admin-key) says. A client may then keep the longer list for 5 minutes, while the next request would get the shorter one. A tool listed this way still answers a call with Redmine's 403. A client that keeps the old list misses a tool the credential just gained, or calls a tool that now fails, for at most 5 minutes. Over stdio, and in a server from `createRedmineMcpServer`, one MCP server already keeps Redmine's global lists, such as statuses and trackers, for the same 5 minutes. Over HTTP, the handler builds an MCP server for each request, so it keeps nothing between requests. Over HTTP with the key header, a client that keeps the list also saves the request to Redmine that each `tools/list` makes to check admin rights.

As of 2026-12-04, we found no client that uses the value:

- Codex turns off the response cache of its MCP library and fetches the list again ([`rmcp_client.rs`](https://github.com/openai/codex/blob/460c589244808f6be679cffa15570af94b8c35df/codex-rs/rmcp-client/src/rmcp_client.rs)).
- VS Code's MCP protocol types define no `ttlMs` ([`modelContextProtocol.ts`](https://github.com/microsoft/vscode/blob/e93a7abd029a1f647aed8d675a40429e32b33325/src/vs/workbench/contrib/mcp/common/modelContextProtocol.ts)).
- Claude Code needs both fields on the 2026-07-28 protocol, and its [changelog](https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md) names no use of the value.
- Claude Desktop, the Grok Build desktop app, and ChatGPT document none.

## Filter a list

List tools filter with `where`, keyed by Redmine's filter names, such as `status_id`, `assigned_to_id`, or `cf_12`. A value or an array of values means equals:

```json
{ "where": { "status_id": "open", "assigned_to_id": "me", "tracker_id": [1, 2] } }
```

An object with one operator picks another comparison: `{ "not": 3 }`, `{ "gte": "2026-10-01" }`, `{ "lte": 5 }`, `{ "between": [1, 10] }`, `{ "contains": "crash" }`, `{ "any": true }`, or `{ "none": true }`. Each filter accepts only the operators Redmine documents for it. `{ "raw": "<t-30" }` sends Redmine's own syntax unchanged, for relative dates and other rare cases. Before it sends any request, the tool refuses an unknown filter or an operator the filter does not take, and the error lists the forms the filter accepts. The tool also refuses filters that Redmine would drop without an error: `category_id` without one `project_id`, and another filter next to `query_id`. `time_entries_list` refuses `from` and `to` next to `query_id`, because Redmine reports the saved query's own period instead. A status word such as `"closed"` stands alone, and `{ "not": "closed" }` means open.

In `tools/list`, `where` has one loose condition for every filter, and its description lists the filters in a table. Each line gives a filter, its value, and what it filters, under the operators it takes:

```text
Takes not, any, none:
assigned_to_id | id, `me` for current user | assignee
Takes gte, lte, between, any, none:
created_on | date | creation date
```

A schema for each filter made the input schema of `issues_list` 48K characters. With the table, it is under 5,000 bytes. The server still checks each call against the forms of each filter.

## Page through a list

A list tool returns one page:

```json
{ "items": [], "total_count": 312, "offset": 0, "limit": 25, "next_offset": 25 }
```

`limit` is 25 by default and at most 100. To read the next page, call the tool again with `offset` set to `next_offset`. `next_offset` is `null` on the last page. A list that Redmine returns whole, such as `issue_statuses_list`, comes in pages the same way.

A page also stops at the [result budget](#result-size). When the next item would take the page's JSON over the budget, the page ends before that item, and `next_offset` names it. So a page may hold fewer than `limit` items. A page holds at least one item, so `next_offset` always moves on. An item over the budget by itself comes alone on its page, which then goes over the budget.

An `issues_list` item is short. It carries only `id`, `project`, `tracker`, `status`, `assigned_to`, `subject`, and `updated_on`, plus the associations that `include` names. Those fields are enough to pick an issue from a search. On a test server, a page of 100 issues was about 27K characters instead of 69K. `fields` adds other item fields, such as `due_date` and `spent_hours`, and the tool's description names them all:

```json
{ "where": { "assigned_to_id": "me" }, "fields": ["due_date", "spent_hours"] }
```

The tool always keeps `id`. Redmine sends `attachments` and `relations` only when asked, so naming one in `fields` asks for it, as `include` does. Before it sends any request, the tool refuses a name in `fields` that is not an item field, and the error lists the item fields.

Items of the other list tools leave out the long fields `description`, `notes`, `text`, `comments`, `journals`, and `changesets`.

Pass `detailed: true` to get every field of each item, the long ones included, or call the `get` tool for one record.

## Results

A tool that returns a record, such as `issues_get` or `issues_create`, returns Redmine's record with the SDK's response fixes applied. One fix turns the `hours` string `"8/1"` into the number 8. Each `api_key` value in it reads `[hidden by @redmine-ts/toolkit]`, as [API keys](security.md#api-keys) describes. A tool with nothing to return, such as `issues_delete`, returns `{ "ok": true }`.

`issues_update` and `issues_transition` with `notes` also return `journal`, the journal that holds the notes, such as `{ "id": 812, "note": 4 }`. To edit the notes, pass `id` to `journals_update`. `note` is N in `#note-N`, counted as `issue_context` counts it. To find the journal, the tool reads the issue's journals before and after the update. It takes the one journal that is newer than all it read before, comes from the key's user, and holds exactly the notes sent. An exact match works because Redmine stores notes as sent. The result has no `journal` when the notes are blank. It also has none when the tool cannot tell which journal is the right one, such as when the same user adds the same notes to the issue at the same time. If a read fails after the update, the result also leaves `journal` out. The result is still a success, because Redmine already added the notes and a retry would add them twice. With `notes`, the tool sends two more requests to Redmine. It also reads `users/current.json`, unless the server [keeps the key's user](#cancel-a-call) from an earlier call.

`issues_update` with `uploads` also returns `attachments`, the files the update attached, such as `[{ "id": 145, "filename": "build.log", "filesize": 2048, "content_type": "text/plain" }]`. Each file comes as `issue_context` lists it, `{id, filename, filesize, content_type, description}`, with `description` left out when the file has none. Pass `id` to `attachments_download`. The files come in the order of `uploads`, and `filename` is the name Redmine stored, which can differ from the one sent, such as `a_b.txt` for `a:b.txt`. A token from `attachments_upload` starts with the id the file keeps once it is attached, such as `145.9f86d081`. After a successful update, the tool reads the issue's attachments once and looks up the id of each upload. With `notes`, that is the same read that finds the journal, so `uploads` adds no request. Without `notes`, the update and that read are the only requests. A refused update makes no read.

Redmine 6.1 and 7.0 can answer an update with success and attach only some of its files. They drop a file whose new `filename` they reject, without an error and without a journal for it. That happens when the server's settings block the name's extension, when the name is over 255 characters, and when no name is left once the path is removed, such as `logs/`. `not_attached` then lists the indexes in `uploads` of the files that are not on the issue, such as `[1]`. The tool sends each `filename` as given. A name that `attachments_upload` took has already passed Redmine's checks, and a dropped file keeps its token. So send the upload again without `filename`, and Redmine attaches it under the name it was uploaded with. `not_attached` also lists a file that someone removed between the update and the read. Upload that file again if the issue still needs it. If the read after the update fails, the result has `attachments_unread` in place of `attachments`, because the update was saved and the tool cannot tell which files it attached. `issue_context` then lists the files the issue has.

`issues_create` with `uploads` returns `attachments` and `not_attached` in the same form. The tool adds `attachments` to `include`. Redmine's 201 response then lists the files it attached to the new issue, in the order of `uploads`. Without that `include`, the response lists no files. So the create is the only request. On a create, Redmine also drops a file for its new `filename` and still answers 201. The response leaves that file out. To attach it, pass its token to `issues_update` without `filename`. With `include: ["attachments"]`, `attachments` lists every file of the new issue in the same form, such as the files that `copy_attachments` copied. With `uploads` too, the uploaded files come first, in the order of `uploads`, and the other files follow. Checked on Redmine 6.1 and 7.0 on 2026-12-18 for a name over 255 characters, a name that is only a path, and a blank name, and the contract tests check it in CI. Nobody measured a blocked extension, which takes the same path in Redmine's code.

`issues_create` and `issues_update` refuse `uploads` before they send anything when an entry cannot attach a file. That covers an entry without a token or with an empty one, which Redmine skips without an error. It covers a token that is not in the form `<id>.<hex digest>`, which Redmine refuses with 422. It covers two tokens with the same attachment id, which name the same file. Such a pair is a token sent twice, which Redmine attaches once. It is also a token and the same token with a leading zero, such as `144.9f86` and `0144.9f86`. Redmine reads both as file 144. Its 201 response to a create then lists that file twice. And it covers a `description` over 255 characters, which Redmine drops. Before it counts, Redmine strips NUL, tab, line breaks, vertical tab, form feed and spaces from both ends of a description, and it counts characters, not UTF-16 units. The tool counts the same way, so it sends a description of 255 emoji. It refuses a long description up front because a file sent again after the update lands in a journal apart from the notes. The error names the entry, such as `uploads[1].description is 300 characters`. A token in that form that Redmine cannot find, such as one already attached, makes Redmine refuse the whole update with 422, and it saves no notes and no file. Checked on Redmine 6.1 and 7.0 on 2026-12-03, and the contract tests check it in CI.

Redmine can send hours as long floats, such as `2.1600000262260437`, or `0.3333333333333333` for the time spent on an issue with a 20-minute entry. Every tool but `raw_request` rounds `estimated_hours`, `total_estimated_hours`, `spent_hours`, `total_spent_hours`, and a time entry's `hours` to two decimals, so the first value reads `2.16`. The issue resource rounds them too. `raw_request` and the SDK return the hours as Redmine sends them.

Every result carries the object twice, as `structuredContent` and as compact JSON in a text block. The tool's `outputSchema` describes it, and the server checks each result against that schema before it answers. `attachments_download` adds the image as an image block after the JSON. A result with a [text that was cut](#read-long-text-in-ranges) adds a resource link to each whole text after the JSON.

### Result size

Clients limit the size of one tool result, and each client handles a larger result in its own way. The table shows the clients that the default budget is set for, as their source code or docs read on 2026-11-30.

| Client                                                                                                                                   | Limit                                                                                                                                                                                                                                                                                                  | What the client counts      | Over the limit                                                                          |
| ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------- | --------------------------------------------------------------------------------------- |
| [Claude Code](https://code.claude.com/docs/en/mcp#mcp-output-limits-and-warnings)                                                        | 50,000 characters, and 25,000 tokens                                                                                                                                                                                                                                                                   | `structuredContent` as JSON | Saves the result to a file and gives the agent a 2 KB preview                           |
| [Codex](https://github.com/openai/codex/blob/b26c32c84315c0a103ca619843d90fc015987458/codex-rs/models-manager/models.json#L15-L18)       | About 48,000 bytes by default, which is 12,000 tokens at 4 bytes a token. That is a 10,000-token policy plus a [20% allowance](https://github.com/openai/codex/blob/b26c32c84315c0a103ca619843d90fc015987458/codex-rs/utils/output-truncation/src/lib.rs#L48-L52). A setting for each tool changes it. | `structuredContent` as JSON | Gives the model the start and the end of the result, with no file to read the rest from |
| [Grok Build desktop app, formerly Cursor](https://forum.cursor.com/t/cursor-truncates-mcp-tool-responses/168384)                         | Not published                                                                                                                                                                                                                                                                                          | The text blocks             | Saves the whole result to a file in the workspace and gives the agent its path          |
| [OpenCode](https://github.com/anomalyco/opencode/blob/4e517ca4987fd57daffef1b47dd16c31c165b114/packages/core/src/tool-output.ts#L13-L14) | 51,200 bytes or 2,000 lines                                                                                                                                                                                                                                                                            | The text blocks             | Keeps the start and saves the whole result to a file                                    |

Codex has the limit in the table when the model calls a tool directly. A tool's `output_token_limit` setting [changes it](https://github.com/openai/codex/blob/b26c32c84315c0a103ca619843d90fc015987458/codex-rs/config/src/mcp_types.rs#L89-L91). When the model calls tools from code, the code gets the whole result, and Codex cuts what the code prints at 10,000 tokens [by default](https://github.com/openai/codex/blob/b26c32c84315c0a103ca619843d90fc015987458/codex-rs/code-mode-runtime/src/output/output_render.rs#L62), which each call can change. Codex keeps the whole result in the session record when the result, [serialized](https://github.com/openai/codex/blob/b26c32c84315c0a103ca619843d90fc015987458/codex-rs/utils/output-truncation/src/lib.rs#L101-L111) with both copies of the JSON, takes at most [64 KiB](https://github.com/openai/codex/blob/b26c32c84315c0a103ca619843d90fc015987458/codex-rs/rollout/src/policy.rs#L16-L17). The model gets only the cut result.

Some clients take less than the default budget:

- VS Code with Copilot saves a result over 8,192 characters to a file.
- Cline keeps the start and the end of a result over 8,000 characters. It counts both copies of the JSON.
- Pi keeps the first and the last 10 KiB of a result over 20 KiB when the model calls the tool directly, and saves the whole result to a file.
- The Grok Build TUI keeps the first 20,000 bytes of a result and saves the whole result to a file.
- [Antigravity CLI](https://github.com/google-antigravity/antigravity-cli/releases/tag/1.4.7) cuts a result over 10 KB and saves the whole result to a file.

To fit under the limits in the table, list tools, `issue_context`, `reference_data`, `issues_get`, the wiki page tools, `attachments_download`, `text_read`, and `raw_request` stop filling a result at a budget. The budget is 32,000 bytes of compact JSON by default, which leaves room for the warning block under each limit the table gives. A list page then ends early, as [Page through a list](#page-through-a-list) describes. On the first page, `issue_context` lists every attachment while the whole result fits. Over the budget, it first cuts the list to the newest attachments in a quarter of the budget, as [Find the attachments](workflow-tools.md#find-the-attachments) describes. It pages through the journals, as [Read an issue with `issue_context`](workflow-tools.md#read-an-issue-with-issue_context) describes. It cuts long notes and descriptions in the order that [Get text that was cut](workflow-tools.md#get-text-that-was-cut) describes. `reference_data` comes whole while it fits. Over the budget, it cuts every list and gives each back what fits, the smallest first, as [Map names to ids with `reference_data`](workflow-tools.md#map-names-to-ids-with-reference_data) describes.

The budget counts UTF-8 bytes, so it holds for a limit in characters too. A text never has more characters than UTF-8 bytes. A Cyrillic letter takes 2 bytes. Pages with long Russian text measured 1.6 to 1.75 bytes per character. The budget counts one copy of the JSON, because most clients read one copy. Claude Code, Codex, and VS Code read only `structuredContent`. The Grok Build desktop app, OpenCode, Antigravity CLI, Pi, and the Grok Build TUI read only the text blocks. Cline reads both. The server measures the result as it sends it, with API keys hidden and with the `warning` field on user-written text. The warning's own text block adds about 140 characters on top.

`REDMINE_MCP_MAX_RESULT_BYTES`, or `maxResultBytes` when you [embed the server](embedding.md), raises the budget for a client that takes more, or lowers it. The value must be from 1,000 to 499,000 bytes. Above 49,000, those tools also carry `_meta["anthropic/maxResultSizeChars"]` in `tools/list`, set to the budget plus 1,000 characters for the warning. With it, Claude Code keeps their results inline instead of saving those over 50,000 characters to a file. Claude Code takes at most 500,000 there, so a larger budget would not keep a result inline.

`issues_get` with `include: ["journals"]` leaves out the oldest journals that do not fit. It adds `journals_omitted`, which counts them, and `journals_before`, as an `issue_context` page does. Pass that `journals_before` to `issue_context` to get the journals left out. Both fields come with every record that has journals. They are `0` and `null` when no journal is left out.

In those journals, a description change over 350 characters or on several lines, and a custom field change on several lines, comes as `{property, name, diff}` in place of `old_value` and `new_value`. The diff is the one `issue_context` shows, as [Read what changed](workflow-tools.md#read-what-changed) describes. A diff that leaves anything out comes with `journal_uri`, such as `redmine://issues/7/journals/41`, which names the journal as Markdown with every diff whole. Other changes keep Redmine's `old_value` and `new_value`.

`issues_get`, `issue_context`, the wiki page tools and `attachments_download` return the first range of a long text, as [Read long text in ranges](#read-long-text-in-ranges) describes. `text_read` pages the rest.

`raw_request` returns a response over the budget as `{status, response_text, response_range, message}`. `status` is Redmine's HTTP status, such as 201 for a create or 202 for a request Redmine accepted but has not finished. `response_text` holds one range of the response's compact JSON, and `response_range` holds `{offset, next_offset, total_length, remaining, uri, hash}`, as [Read long text in ranges](#read-long-text-in-ranges) describes. `total_length` counts the UTF-16 code units of the whole JSON, not its bytes. `message` first suggests narrowing the request, with `limit` and `offset`, `fields` or fewer `include` values where the endpoint has them, and then names `response_offset` for the rest. When the full response holds user-written text, the result starts with the [`warning` field](security.md#safety-checklist), as a `{response}` result would. The budget counts the warning.

### Read long text in ranges

A list pages through its items, but one record can hold a text that alone passes the budget, such as a 200 KB wiki page. These tools return such a text in ranges:

| Tool                                                  | Text                                            | Range field               | Hash field when whole    | Continue with                        |
| ----------------------------------------------------- | ----------------------------------------------- | ------------------------- | ------------------------ | ------------------------------------ |
| `wiki_get`, `wiki_get_version`, `wiki_get_start_page` | The page's `text`                               | `text_range`              | `text_hash`              | `text_read`                          |
| `issues_get`                                          | The `description`                               | `description_range`       | `description_hash`       | `text_read`                          |
| `issues_get` with `include: ["journals"]`             | The `notes` of a journal that stays on the page | `notes_range`             | `notes_hash`             | `text_read`                          |
| `issue_context`                                       | The issue's `description`                       | `issue.description_range` | `issue.description_hash` | `text_read`                          |
| `issue_context`                                       | The `notes` of a journal on the page            | `notes_range`             | `notes_hash`             | `text_read`                          |
| `attachments_download`                                | The `text` of a text attachment up to 5 MiB     | `text_range`              | none                     | `text_read`                          |
| `raw_request`                                         | The response's compact JSON, in `response_text` | `response_range`          | none                     | `raw_request` with `response_offset` |

A text comes whole, with no range field and no link, while the whole result fits the budget or the range would hold all of it. A whole text that is not empty carries the hash field of the table beside it. It holds the `hash` that the text's range would carry, so a description, a journal's notes and a wiki page name their version whether they come whole or cut. [`text_edit`](workflow-tools.md#edit-a-long-text-with-text_edit) takes that `hash`, so an edit needs no `text_read` first. An empty text carries neither field.

A text that does not come whole was cut. The field holds one range of the text, and the range field beside it holds `{offset, next_offset, total_length, remaining, uri, hash}`:

- `offset` is where the range starts, and `total_length` is the length of the whole text. Both count UTF-16 code units, as JavaScript counts a string's length.
- `next_offset` is where the next range starts, and `null` after the last one.
- `remaining` is `total_length - next_offset`, and `0` after the last range. A range field with `remaining` above 0 says that the text was cut.
- `uri` names the resource that holds the whole text. A wiki page's `uri` names the version the tool read, such as `redmine://projects/web/wiki/Install?version=4`. No resource holds an API response, so the `uri` of `response_range` is always `null`, and a `raw_request` result carries no link.
- `hash` is the first 12 hex characters of the SHA-256 of the whole text's UTF-8. Every range of one text has the same `hash`.

`issues_get`, `issue_context`, the wiki page tools and `attachments_download` return the first range, from offset 0. To read the rest, pass `uri`, `next_offset` as `offset`, and `hash` to [`text_read`](#page-a-text-with-text_read). That holds for a range that came back empty too. The ranges of one text join into the whole text. A range is only a view, so it never changes what Redmine stores.

`issues_get` cuts the description first, then the notes of the journals it keeps, from the newest, until the record fits. `issue_context` cuts a long description or long notes to their overview, in the order that [Get text that was cut](workflow-tools.md#get-text-that-was-cut) describes. The overview takes an eighth of the budget in bytes. So its first range ends near 4,000 bytes at the default budget, and not at the budget. A tool refuses an offset past the end of the text, or one between the two halves of a character such as an emoji, with kind `invalid_input`.

A range ends at a line break when one falls in its second half, so a Markdown or Textile line comes whole. A range that reaches the end of the text ends there. Otherwise it ends at the last whole character that fits, so a line longer than the budget comes in pieces. The cut never falls inside a character. Only the text being paged takes a floor: the description in `issues_get`, the page text in the wiki page tools, the text of an attachment in `attachments_download`, the text in `text_read`, and the response in `raw_request`. When the rest of the result leaves it less than a quarter of the budget, as next to a long note, it takes a quarter of the budget anyway. So the first range of a description shows its start, and each `text_read` call moves on. Every other range takes only the room that fits. It can come back empty, with `next_offset` equal to its `offset`, when the rest fills the budget. Its `uri` and link still name the whole text, and `text_read` pages it.

The text is cut by bytes first and by lines second, because the budget counts bytes. GitLab cuts files and wiki pages into parts of 500 lines, capped at 32 KB, in [`line_window.rb`](https://gitlab.com/gitlab-org/gitlab/-/blob/master/app/services/mcp/tools/concerns/line_window.rb). A count of lines does not fit a byte budget, so GitLab needs a second cursor for a line that passes the cap. Thirteen pages of the redmine.org wiki, read on 2026-12-18, had no line over 657 bytes, and a median line of 8 to 53 bytes. So a range that ends at a line break in its second half loses at most half the room, and in practice less than one line. One offset that counts characters serves both cases.

#### Page a text with `text_read`

`text_read` takes `{uri, offset, from_end, hash}` and returns `{uri, text, range}`, with `range` as above. `uri` is a range's `uri` or any URI of the templates below, `offset` is `0` by default, and `hash` is optional. It is a read tool in the `workflow` group, so every access mode lists it. A [`tools` setting](#choose-tools-by-group) that lists any tool in the table above lists `text_read` too. It holds to the result budget and cuts the text as the tools in the table do. A text that fits comes whole, with `next_offset` `null` and `remaining` `0`. For a wiki page URI without `?version`, `range.uri` names the version it read, so the next call with `range.uri` reads the same version. Call it again with `offset` set to `range.next_offset` and the same `hash` until `remaining` is `0`.

- `from_end: true` returns the last part of the text that fits, where a log shows its error. The part starts at a line start when one falls in its first half. Otherwise it starts at the first whole character that fits. `range.offset` names where the part starts. Its `next_offset` is `null`, and its `remaining` is `0`. To read the text before the part, page from offset 0 up to that `range.offset` with the same `hash`. `text_read` refuses a call with both `from_end` and `offset` with kind `invalid_input`.
- When `hash` is given and the text no longer has it, such as after an edit to the wiki page, `text_read` refuses with kind `text_changed`. Its message says to start again from offset 0 without `hash`, and its JSON carries the new `hash`.
- An offset past the end of the text, or one inside a character, is refused with kind `invalid_input`.
- A URI that no template matches is refused with kind `invalid_input`, and nothing is sent.
- An attachment that is not text, or one over 5 MiB, is refused with kind `invalid_input`, and the message names `attachments_download`. The server checks the size Redmine reports before it downloads anything.
- A text attachment has the same `uri`, text and `hash` in `attachments_download` and in `text_read`, because both decode it the same way. Each call downloads the whole file again, because Redmine does not promise to answer a range request.

Some clients save a result over their limit to a file, as [Result size](#result-size) lists. For them, a resource read of `uri` returns the whole text at once, and the client keeps it in that file. Other clients get the text a range at a time from `text_read`.

#### Edit a text with `text_edit`

`text_edit` takes `{uri, hash, edits, comment}` and writes one text. `uri` names a description, a journal's notes, or a wiki page with or without `?version`. `hash` is the hash of the text as the agent read it, from a hash field or a range above, or from the last `text_edit`. Each edit is `{old, new, count}`. It is a write tool in the `workflow` group, so `read-only` does not list it. [Edit a long text with `text_edit`](workflow-tools.md#edit-a-long-text-with-text_edit) describes the matching, the refusals, the window between its read and its write for each text, and the hidden key.

#### Page a response with `raw_request`

`raw_request` takes `response_offset` and `response_hash` for a `GET` only. Send the same method, path, and query again, with `response_offset` set to `response_range.next_offset` and `response_hash` set to `response_range.hash`, until `remaining` is `0`. The server sends the `GET` again on every call, and the ranges join into the whole response while it stays the same. A response that fits comes as `{response}`, unless `response_offset` is above 0. `text_read` does not read these ranges, so a [`tools` setting](#choose-tools-by-group) does not list it for `raw_request`.

- When `response_hash` is given and the response no longer has it, such as after an edit to a listed issue, `raw_request` refuses with kind `text_changed`. Its message says to start again from offset 0 without `response_hash`, and its JSON carries the new `hash`.
- An offset past the end of the response, or one inside a character, is refused with kind `invalid_input`.
- A write is never sent twice. `response_offset` or `response_hash` on a `POST`, `PUT`, `PATCH`, or `DELETE` is refused with kind `invalid_input`, and nothing is sent. A write response over the budget still comes cut, with `response_range`, and its message says that the rest cannot be read again. A `read-only` server sends no write, so its description of `raw_request` leaves that sentence out.

#### Resource templates

A cut text comes with a resource link to the whole text, after the JSON, as the [MCP specification](https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/docs/specification/2026-07-28/server/tools.mdx) describes. The range stays in the result, because some clients show a resource link only as text. A client that reads resources gets the whole text from the link in one read. The server lists these resource templates, and `text_read` reads each of them:

| URI template                                              | Text                                                                                   | MIME type       |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------- | --------------- |
| `redmine://projects/{project_id}/wiki/{title}{?version}`  | A wiki page's text, at `version` when given. A `text_range` names the version it read. | `text/plain`    |
| `redmine://issues/{issue_id}/description`                 | An issue's description                                                                 | `text/plain`    |
| `redmine://issues/{issue_id}/journals/{journal_id}/notes` | One journal's notes                                                                    | `text/plain`    |
| `redmine://issues/{issue_id}/journals/{journal_id}`       | One journal as Markdown, with its notes and every change                               | `text/markdown` |
| `redmine://attachments/{id}`                              | The content of a text attachment, such as a log, up to 5 MiB                           | `text/plain`    |

A read returns the text whole, because resources have no budget. The journal starts with the warning about user-written text and a heading with the issue, `#note-N`, the date, the author and the journal id. Each change follows as `issue_context` shows it, with ids resolved to names, and then the notes, quoted. Nothing in it is cut, so a change to a long description shows every changed line in full. A cut diff's `journal_uri` names this text. An attachment counts as text when its content type or extension says so, as for `attachments_download`, and comes decoded as UTF-8. Each read downloads the whole file, so the server reads an attachment only up to 5 MiB, Redmine's default attachment limit, and downloads nothing over it. A missing record, or one the key cannot see, returns an MCP error. An attachment that is not text, or one over 5 MiB, returns an `InvalidParams` error that names `attachments_download`. The [`redmine://issues/{id}` resource](workflow-tools.md#read-an-issue-as-a-resource) cuts long text and names the `text_read` call for the rest in a line of its own.

## Cancel a call

A client cancels a call over Streamable HTTP by closing the call's response stream, and over stdio by sending `notifications/cancelled`. The server then aborts the call's requests to Redmine and sends no more for it. It sends no result for the call and reports no error. When the client leaves before the server starts the call, the server answers HTTP 499 with no body and sends Redmine nothing, under every protocol version.

Redmine keeps a write that it received before the cancel. A cancelled `issues_update` may have saved its changes and notes, and its client never learns whether it did. Read the record before you send the write again.

An MCP server keeps the lists of statuses, trackers, priorities, time entry activities and custom fields, and the key's own user, for 5 minutes. Over stdio, and in a server from `createRedmineMcpServer`, one MCP server answers every call, so calls share these lists. Over HTTP, the handler builds an MCP server for each request, so calls share nothing. Two `reference_data` calls over HTTP fetch the statuses twice. A cancelled call stops waiting for such a list. The server aborts the request for the list only when no other call waits for it, and then keeps nothing.

## Errors

A failed Redmine request comes back as a tool result with `isError: true`, never as a protocol error. Over OAuth, a sign-in that Redmine refuses gets HTTP 401 instead, and a call beyond the token's scope gets HTTP 403. Three cases keep the error result, as [What holds either way](authentication.md#what-holds-either-way) describes:

- A call that the server's own mode refuses.
- A request in which Redmine may have applied a write.
- A Redmine 401 on a path outside its REST formats, `.json` and `.xml`.

The first text block says what went wrong and what to do. The last text block is the SDK's error as JSON, with a `kind` such as `validation`, `not_found`, `conflict`, `invalid_input`, `access_denied`, or `unsupported_version`.

- A 422 carries Redmine's own messages, such as `Subject cannot be blank`, in the user's language.
- A 404 says to check the ids.
- A wiki title that someone renamed, or moved to another project's wiki, with a redirect fails with the kind `moved` in `wiki_get`, `wiki_get_version`, `wiki_delete`, and `wiki_get_start_page`. The message names the call that reaches the page, with its `project_id` and `wiki_page_title`, and `page` in the JSON holds both. For `wiki_get_start_page`, that call is `wiki_get`. The tool sends nothing to the new address, so `wiki_delete` deletes nothing until you call it again with them.
- Any other redirect that the tool does not follow fails with the kind `moved`, and the tool sends nothing to its `location`. A read follows a redirect only within `REDMINE_URL`. A file download, such as `attachments_download` or `attachments_save`, also follows one to https elsewhere without the API key. A write follows none. The message says why the tool stopped. When the redirect names the same API path at another address, the message names that address. Set `REDMINE_URL` to it only when it is the server's real address. A proxy that ends TLS without `X-Forwarded-Proto` makes Redmine redirect to an `http://` address, and an API key sent there travels in clear text. [Handle redirects](../sdk/configuration.md#handle-redirects) lists every case.
- A 403 from a [tool that needs an admin key](#tools-that-need-an-admin-key) says so, and names what works without one.
- Before it sends any request, the tool refuses input that does not match its schema, a filter form that the filter does not take, or a name in `fields` that is not an item field. The error has the kind `invalid_input`. For an unknown argument, the message names it and lists the arguments the tool takes. For a bad filter, the message lists the forms the filter accepts. For a bad field name, it lists the item fields.
