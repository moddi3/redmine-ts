# Use Redmine plugins

The typed tools cover Redmine itself, and RedmineUP Checklists when the [plugins setting](#turn-on-typed-support-with-the-plugins-setting) names it. Other plugins add their own REST routes and fields, and an agent reaches them with [`raw_request`](tools.md). This page describes the typed Checklists support, then gives one `raw_request` recipe for each of five common plugins: the endpoints, a sample call, and the pitfalls. Each sample is the tool's JSON arguments, as a client sends them.

## Turn on typed support with the plugins setting

The plugins setting names the plugins your Redmine has. The default names none. Each name adds typed tools and fields for that plugin, and an unknown name stops the server at startup, or throws a `TypeError` from the toolkit.

| Where                                          | Setting                                                    |
| ---------------------------------------------- | ---------------------------------------------------------- |
| The MCP server                                 | `REDMINE_MCP_PLUGINS=checklists` or `--plugins checklists` |
| `createRedmineMcpServer`, `createRedmineTools` | `plugins: ["checklists"]`                                  |
| `createRedmineMcpHandler`                      | `plugins: ["checklists"]`                                  |

`checklists` is the only name today. It adds:

- [`checklists_update`](#change-checklist-items-with-checklists_update), in the `checklists` tool group, which `full` and `no-delete` list.
- The checklist in [`issue_context`](#read-the-checklist-in-issue_context) and in the `redmine://issues/{id}` resource, at the cost of one more request for each first page.

Without the setting, the server lists neither, and `issue_context` sends no checklist request. The server never detects plugins on its own. Redmine's REST API does not list installed plugins, and a plugin that is installed may still be off for a role or a project.

### Why a setting and not a tool group

The [tools setting](tools.md#choose-tools-by-group) only removes tools, and without it the server lists every tool. A `checklists` group that the tools setting alone controlled would therefore switch itself on for every deployment, including those without the plugin. Its tool would fail on every call there, and its listing would cost tokens in every session.

Other servers that pick tools by group have a base set: in [Grafana MCP](https://github.com/grafana/mcp-grafana), the categories in the default value of `--enabled-tools` are on and the rest wait until a deployment adds them, and in [mcp-atlassian](https://mcp-atlassian.soomiles.com/docs/configuration), `TOOLSETS=default` names six core toolsets. A plugin group fits there as one of the groups left out of the base. Here no base exists, so the plugin needs its own switch. [jztan/redmine-mcp-server](https://github.com/jztan/redmine-mcp-server) turns each plugin on with its own variable, such as `REDMINE_CHECKLISTS_ENABLED`, off by default. RedmineUP's own [Agent](https://www.redmineup.com/pages/help/agent/mcp-tools-reference) exposes checklists as fields of its issue tools: `checklists_attributes` on create and update, and `checklists` on get.

This server takes from both. One setting lists every plugin, so adding a plugin adds a name and not a variable. The checklist appears in `issue_context`, where an agent reads an issue anyway. Writes go through one tool, because `issues_update` has a closed schema that the SDK generates from Redmine's own API, and the plugin's write format has traps that a tool can hide. The tool still sits in a group of its own, so `REDMINE_MCP_TOOLS` can leave it out even when the plugin is on.

### Change checklist items with `checklists_update`

One call changes any number of items on one issue:

```json
{
  "issue_id": 7,
  "add": [
    { "subject": "Write a test", "position": 2 },
    { "subject": "Release", "is_section": true }
  ],
  "change": [
    { "id": 31, "is_done": true },
    { "id": 32, "subject": "Fix the login form" }
  ],
  "delete": [33]
}
```

| Input      | What it takes                                                                                                                                                        |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `issue_id` | The issue.                                                                                                                                                           |
| `add`      | New items, each with `subject`, and optional `is_done`, `is_section`, and `position`.                                                                                |
| `change`   | Existing items by `id`, each with any of `subject`, `is_done`, `is_section`, and `position`. The ids come from `checklist` in `issue_context` or in the last result. |
| `delete`   | Ids of items to delete.                                                                                                                                              |

- `position` is the item's place in the list after the call, counted from 1. A place past the end puts the item last, after the new items without a position. Items given the same place keep the order of the call, with the changed items before the new ones. Without it, a new item goes to the bottom and an existing one stays where it is.
- `is_section: true` makes the item a section header, which groups the items below it. The plugin leaves sections out when it sets the issue's done ratio from its items.
- A subject is 1 to 1,000 characters and not blank. The plugin drops a blank one without an error, and answers 422 to a longer one.
- The tool reads the list, writes every change with one `PUT issues/{id}.json`, and reads the list again. It returns `{issue_id, checklist}`: every item in order, each as `{id, subject, is_done, is_section}`.
- The plugin writes no journal for a checklist change, so the issue's history does not show it. The tool's description tells the agent so.

The tool hides the plugin's traps that the [recipe](#manage-checklist-items-with-redmineup-checklists) lists:

- It sends `checklists_attributes` as an object keyed by index, because Redmine answers 500 to an array on an existing issue.
- It sends each changed item's `subject` again, from the list it read, because the plugin otherwise drops the change without an error.
- The plugin stores a position as given, without moving the other items, and puts a new item with a taken position at the bottom instead. So when a call places an item, the tool numbers every item from 1 and sends the position of each item whose place changes. An item that someone else adds between the tool's read and its write can then share a position with one the tool numbered.
- It compares the list after the write with what it asked for, including where each placed item ended up. The plugin answers 204 to changes it drops, such as every change by a user without the permissions below, so the tool reports those as an error, a dropped move included.

Errors:

| Case                                                              | Result                                                                                                                                                                                                     |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `delete` in `no-delete`                                           | Refused before any request, with kind `access_denied`. Add, change, and tick still work.                                                                                                                   |
| Any call in `read-only`                                           | Refused before any request. `read-only` does not list the tool.                                                                                                                                            |
| An id that the issue's checklist lacks                            | Kind `unknown_item`, with the list as it is. Nothing is sent.                                                                                                                                              |
| An item deleted by someone else after the tool read the list      | Kind `unknown_item`, which says the checklist changed since the read, with the list as it is. Redmine answered 404 and changed nothing.                                                                    |
| The issue does not exist, or the key's user may not see it        | Kind `not_found` or `forbidden`, which says which. The plugin answers 403 for an issue the user may not see, so the tool asks Redmine for the issue itself before blaming View checklist. Nothing is sent. |
| The user lacks View checklist                                     | Says that reading the checklist takes `view_checklists`. Nothing is sent.                                                                                                                                  |
| The user lacks Edit checklist items and Done checklist items      | Kind `not_applied`. Redmine answered 204 and changed nothing.                                                                                                                                              |
| Some changes did not apply                                        | Kind `not_applied`, which names each change that did not apply, with the list as it is now.                                                                                                                |
| The plugin is not installed                                       | Says that Redmine answered 404 for `issues/{id}/checklists.json` while the issue exists. Nothing is sent.                                                                                                  |
| The call names no item, or one item in both `change` and `delete` | Kind `invalid_input`. Nothing is sent.                                                                                                                                                                     |
| The server runs without the plugins setting                       | Kind `plugin_off`, which names the setting. Nothing is sent.                                                                                                                                               |

The key's user needs View checklist (`view_checklists`), and Edit checklist items (`edit_checklists`) or Done checklist items (`done_checklists`), in the issue's project. Done checklist items alone is enough for every change, as [Turn it on](#turn-it-on-3) explains. The user also needs to be allowed to update the issue, such as with Edit issues, because the write goes through `PUT issues/{id}.json`.

### Read the checklist in `issue_context`

With the setting, the first page of [`issue_context`](workflow-tools.md#read-an-issue-with-issue_context) adds one `GET issues/{id}/checklists.json`, sent alongside the other reads:

- `checklist` holds every item, top first, each as `{id, subject, is_done, is_section}`.
- The [result budget](tools.md#result-size) keeps the checklist whole, as it keeps relations and subtasks. It cuts attachments, journals, notes, and the description first.
- When the key's user lacks View checklist, or Redmine answers 404 because the plugin is not installed, `checklist` is absent and `checklist_unavailable` says which. The rest of the result comes as usual.
- A `journals_before` or `journals_after` page leaves the checklist out and sends no checklist request.

The `redmine://issues/{id}` resource adds a Checklist section, with `- [x]` for a done item, `- [ ]` for an open one, and the section headers in bold.

## How each recipe was checked

| Plugin                                                                    | Version checked | Source                                    | Run through `raw_request`                                               |
| ------------------------------------------------------------------------- | --------------- | ----------------------------------------- | ----------------------------------------------------------------------- |
| [additional_tags](#read-and-set-issue-tags-with-additional_tags)          | 4.7.0           | Plugin source                             | Yes, on Redmine 7.0.4 with additionals 4.7.0 and PostgreSQL, 2026-12-18 |
| [DMSF](#manage-documents-with-dmsf)                                       | 4.1.3           | Plugin source and its `extra/api` samples | Yes, on Redmine 6.1.7 with SQLite, 2026-12-18                           |
| [RedmineUP Agile](#read-agile-data-and-sprints-with-redmineup-agile)      | 2.0.0           | RedmineUP's help pages                    | No                                                                      |
| [RedmineUP Checklists](#manage-checklist-items-with-redmineup-checklists) | Light 4.1.0     | Plugin source and RedmineUP's help pages  | The same requests over HTTP, on Redmine 6.1.7 and 7.0.4, 2026-12-18     |
| [RedmineUP Helpdesk](#read-and-create-tickets-with-redmineup-helpdesk)    | 4.6.2           | RedmineUP's help pages                    | No                                                                      |

RedmineUP sends its free editions only to an email address, and sells Helpdesk only as PRO. The Checklists recipe ran against Light 4.1.0, taken from a public mirror of the release. Nobody ran the Agile and Helpdesk recipes. They follow the vendor's help pages and say where those pages leave something out.

## What `raw_request` can send

These limits decide which plugin routes an agent can use.

- `method` is `GET`, `POST`, `PUT`, `PATCH`, or `DELETE`. `path` is relative to `REDMINE_URL`, with no leading slash.
- End the path in `.json`. Redmine accepts the API key only on its REST formats. Without the ending, the live runs got 401 or 406.
- `query` takes strings, numbers, booleans, and arrays of strings or numbers. An array goes out as `key[]=a&key[]=b` unless `array_format` says `comma` or `repeat`. A key such as `"fields[status_id]"` goes out as written.
- `body` is any JSON value, sent as `application/json`. Send a JSON object, not a string that holds JSON. A `GET` takes no body.
- The tool sends no XML and no binary body. A route that takes only XML, or a raw file upload, is out of reach.
- The tool asks for JSON and returns parsed JSON under `response`, or `null` for an empty body. Any other answer is an error, even when Redmine finished the work first. A write that answers with a redirect or an HTML page fails after it ran. The tool follows no redirect for a write, and a `GET` only within `REDMINE_URL`. A file download fails too.
- On a plugin route, the [access mode](tools.md#access-modes) checks the method and nested `_destroy`. `read-only` sends only `GET`. `no-delete` refuses `DELETE`, and `_destroy` inside a field that ends in `_attributes`. Any other plugin route that deletes on a `POST` or `PUT` goes through in `no-delete`, as [Security model](security.md#what-limits-the-agent) explains. The recipes name each such route.
- A response over the [result budget](tools.md#result-size) comes back cut. Ask for smaller pages.

Every recipe also needs the REST API on, under Administration, Settings, API, and the project module that the recipe names.

## Read and set issue tags with additional_tags

[additional_tags](https://github.com/alphanodes/additional_tags) by AlphaNodes adds tags to issues and wiki pages. It needs the [additionals](https://github.com/alphanodes/additionals) plugin, Redmine 7.0.4 or later, and MySQL or PostgreSQL. additionals refuses to start on SQLite.

### Turn it on

- Issue tags and wiki tags are off by default. Check "Activate issue tags" and "Activate wiki tags" in the plugin's settings, under Administration, Plugins. The project needs the Issue tracking or Wiki module.
- Give roles the permissions under Issue tracking. Display issue tags (`view_issue_tags`) reads tags, Edit issue tags (`edit_issue_tags`) sets existing tags, and Create issue tags (`create_issue_tags`) also allows new ones.
- Wiki tags need `add_wiki_tags`, under Wiki, to change them.

### Endpoints

| Task                       | Method | Path                              | Query and body                                                                                         |
| -------------------------- | ------ | --------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Read an issue's tags       | `GET`  | `issues/{id}.json`                | The issue carries `tags: [{id, name}]`. `issues_get` returns the field as well.                        |
| Set an issue's tags        | `PUT`  | `issues/{id}.json`                | `{"issue": {"tag_list": ["backend", "urgent"]}}`. The list replaces every tag.                         |
| Find issues with a tag     | `GET`  | `issues.json`                     | `tags=urgent`, or the long form `f[]=tags`, `op[tags]` set to `=`, `v[tags][]=urgent`                  |
| List tags with their count | `GET`  | `additional_tags.json`            | `type=issue` or `type=wiki`, and an optional `project_id`                                              |
| Find wiki pages with a tag | `GET`  | `projects/{id}/wiki/index.json`   | `tag=howto`                                                                                            |
| Set a wiki page's tags     | `PUT`  | `projects/{id}/wiki/{title}.json` | `{"wiki_page": {"text": "<the page's current text>", "tag_list": ["howto"]}}`. Unconfirmed, see below. |

### Sample call

```json
{
  "method": "PUT",
  "path": "issues/1.json",
  "body": { "issue": { "tag_list": ["backend", "urgent"], "notes": "Tagged for triage." } }
}
```

Redmine answers 204, so the result is `{"response": null}`. Read the issue to see the tags.

### Pitfalls

- `issues/{id}.json` has no `tags` when issue tags are off, or when the key lacks `view_issue_tags`. With issue tags off, the `tags` filter is also ignored and returns every issue, and `additional_tags.json` answers 422 "Tag type is not provided or not supported". A `PUT` with `tag_list` still stores the tags. A missing `tags` field therefore does not mean the issue has none.
- Redmine drops `tag_list` without an error when the key lacks `edit_issue_tags`, or names a new tag without `create_issue_tags`. The rest of the update, such as `notes`, still saves, and the answer is 204. Read the issue again to check the tags.
- `tag_list` replaces the whole set. Send the tags to keep with the new one. `[]` removes every tag. A string such as `"alpha, beta"` splits at commas into two tags.
- `issues.json` lists no tags. Only `issues/{id}.json` carries them.
- `issues_update` refuses `tag_list` and `issues_list` refuses a `tags` filter, so both need `raw_request`.
- `additional_tags.json` needs `type`. Without it, the answer is 422.
- Setting wiki tags through the API is unconfirmed, because the live run did not try it. The source supports it. The plugin reads `tag_list` in the wiki page's `safe_attributes=`, which Redmine's API-enabled wiki update calls. Send the page's current `text` with the tags. Redmine saves the body's `text` as the new content, and a body without it fails with 422. A title that does not exist creates a new page. Redmine also drops `tag_list` silently without `add_wiki_tags` or with wiki tags off. The plugin's own `update_tags` route answers HTML only.

## Manage documents with DMSF

[DMSF](https://github.com/danmunn/redmine_dmsf) replaces Redmine's Documents module with folders, files, and revisions. Version 4.1.3 needs Redmine 6.0 or later.

### Turn it on

- Turn on the DMSF module in the project.
- Give roles the DMSF permissions. `view_dmsf_folders` lists folders, and `view_dmsf_files` reads files and allows the `entries.json` route. `folder_manipulation` creates, edits, and deletes folders, and a folder deleted for good takes its files and subfolders with it. `file_manipulation` commits uploads, adds revisions, and copies or moves entries. `file_delete` deletes files.

### Endpoints

DMSF wraps each body in a root key, shown in the table.

| Task                          | Method   | Path                                   | Query and body                                                                                                               |
| ----------------------------- | -------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| List a folder                 | `GET`    | `projects/{id}/dmsf.json`              | `folder_id` or `folder_title`, `limit`, `offset`. Without either, the project's root.                                        |
| Create a folder               | `POST`   | `projects/{id}/dmsf/create.json`       | `{"dmsf_folder": {"title", "description", "dmsf_folder_id"}}`. `dmsf_folder_id` is the parent, left out for the root.        |
| Rename or edit a folder       | `POST`   | `projects/{id}/dmsf/save.json`         | `folder_id` in the query, and the same body as create                                                                        |
| Add a file                    | `POST`   | `projects/{id}/dmsf/commit.json`       | `{"attachments": {"folder_id", "uploaded_file": {"name", "title", "description", "comment", "token"}}}`                      |
| Read a file and its revisions | `GET`    | `dmsf/files/{id}.json`                 | None                                                                                                                         |
| Add a revision                | `POST`   | `dmsf/files/{id}/revision/create.json` | `{"dmsf_file_revision": {"title", "name", "description", "comment"}, "version_major", "version_minor", "version_patch"}`     |
| Copy or move entries          | `POST`   | `projects/{id}/dmsf/entries.json`      | `ids` such as `["file-1", "folder-2"]`, and `copy_entries` or `move_entries`. Body `{"dmsf_entries": {"target_folder_id"}}`. |
| Delete a file                 | `POST`   | `dmsf/files/{id}/delete.json`          | `commit=yes` deletes for good. Without it, the file goes to the trash.                                                       |
| Delete a file                 | `DELETE` | `dmsf/files/{id}.json`                 | The same `commit` query                                                                                                      |
| Delete entries                | `POST`   | `projects/{id}/dmsf/entries.json`      | `ids`, and `delete_entries` for the trash or `destroy_entries` for good                                                      |
| Delete a folder               | `DELETE` | `projects/{id}/dmsf/delete.json`       | `folder_id`, and `commit=yes` to delete for good                                                                             |

To add a file, upload it first with `attachments_upload`. DMSF's own upload route takes only a binary body, but `commit.json` accepts the token that `attachments_upload` returns. The live run committed such a token.

### Sample call

```json
{
  "method": "POST",
  "path": "projects/docs/dmsf/commit.json",
  "body": {
    "attachments": {
      "folder_id": 1,
      "uploaded_file": {
        "name": "spec.txt",
        "title": "Spec",
        "description": "First draft",
        "comment": "Initial",
        "token": "7.9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"
      }
    }
  }
}
```

The result is `{"response": {"dmsf_files": [{"id": 1, "name": "spec.txt"}], "total_count": 1}}`.

### Pitfalls

- Two routes delete on a `POST`, so `no-delete` sends them. `dmsf/files/{id}/delete.json` moves a file to the trash, and with `commit=yes` deletes it for good. `entries.json` with `delete_entries` or `destroy_entries` does the same for many entries. The live run deleted a file for good this way in `no-delete` mode. Of the access modes, only `read-only` stops these routes.
- Removing `file_delete` from the key's roles does not stop deletion. `entries.json` checks only `folder_manipulation` before it deletes a folder named as `folder-N`. With `destroy_entries`, DMSF destroys that folder, and its files and subfolders go with it. When the agent must not delete, keep both `file_delete` and `folder_manipulation` out of the key's roles, or use `read-only`.
- `entries.json` answers with a redirect to an HTML page, so `raw_request` reports a `moved` error. The copy, move, or delete has already happened. List the target folder to check, and do not repeat the call.
- `save.json` sets the parent from `dmsf_folder_id`. Without it, the folder moves to the project's root. `save.json` also clears the folder's role and user permissions unless the body repeats them under `permissions`. The live run saw both.
- `create.json` and `save.json` need `description`, even as `""`. Without it, Redmine answers 500.
- `total_count` in `dmsf.json` counts the entries on the page, not in the folder. With `limit: 1` in a folder of two, it is 1. Page with `offset` until a page holds fewer entries than `limit`.
- `ids` in `entries.json` are typed strings: `file-1`, `folder-2`, `file-link-3`, `folder-link-4`, or `url-link-5`. `dmsf.json` gives each node's `id` and `type`.
- `version_major`, `version_minor`, and `version_patch` of a revision sit beside `dmsf_file_revision`, not inside it. A revision without an upload keeps the last revision's content.
- A file's `content_url` downloads the content, which is not JSON, so `raw_request` cannot fetch it.
- A file revision spells its workflow state `dmsf_worklfow_state`.

## Read Agile data and sprints with RedmineUP Agile

[RedmineUP Agile](https://www.redmineup.com/pages/help/agile) adds boards, story points, and sprints. These recipes follow RedmineUP's help pages. The plugin's help index names version 2.0.0, last updated 2026-12-08. Nobody ran them.

### Turn it on

- Turn on the Agile module in the project.
- Reading sprints needs View issues. Creating, changing, and deleting them needs Manage sprints, which the help page marks as PRO.
- The issues timeline is PRO, as its help page says. The help pages do not say which edition has the Agile data or the sprint reads.

### Endpoints

| Task                       | Method   | Path                                        | Query and body                                                                                                                                   |
| -------------------------- | -------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Read an issue's Agile data | `GET`    | `issues/{id}/agile_data.json`               | Returns `agile_data` with `id`, `issue_id`, `position`, `story_points`, `agile_sprint_id`                                                        |
| Put an issue in a sprint   | `PUT`    | `issues/{id}.json`                          | `{"issue": {"agile_data_attributes": {"agile_sprint_id": 3}}}`                                                                                   |
| List sprints               | `GET`    | `projects/{id}/agile_sprints.json`          | `name`, `status` (`open`, `active`, `closed`), `from`, `to`, `include_shared=1`, `limit` (25 by default), `offset`                               |
| Read a sprint              | `GET`    | `projects/{id}/agile_sprints/{sprint}.json` | `include=issues` adds its issues                                                                                                                 |
| Create a sprint            | `POST`   | `projects/{id}/agile_sprints.json`          | `{"agile_sprint": {"name", "start_date", "end_date", "status", "sharing"}}`                                                                      |
| Change a sprint            | `PUT`    | `projects/{id}/agile_sprints/{sprint}.json` | `{"agile_sprint": {"name": "New name"}}`                                                                                                         |
| Delete a sprint            | `DELETE` | `projects/{id}/agile_sprints/{sprint}.json` | None                                                                                                                                             |
| Read issue history         | `GET`    | `agile/issues_timeline.json`                | `issue_ids` (up to 100), `fields[NAME]`, `from`, `to`, `mode` (`events` or `durations`), `include` (an array), `count_only=1`, `limit`, `offset` |

### Sample call

```json
{
  "method": "GET",
  "path": "projects/agile/agile_sprints.json",
  "query": { "status": "active", "include_shared": 1, "limit": 10 }
}
```

### Pitfalls

- Create and change bodies take `status` and `sharing` as integers, and responses give them as strings. In a body, `status` is 0 open, 1 active, 2 closed, and `sharing` is 0 none, 1 descendants, 2 hierarchy, 3 tree, 4 system. The list query takes `status` as `open`, `active`, or `closed`.
- Changing a sprint answers 204, so the result is `{"response": null}`. Read the sprint to see it.
- A sprint's dates may not overlap another sprint in the project, unless one is shared or the plugin settings allow overlaps. A sprint with open issues cannot be closed. An unreadable date in the list query answers 422.
- The sprint help page says that deleting a sprint keeps its issues and only unlinks them. The 2.0.0 changelog on the plugin's help index says that a sprint with issues cannot be deleted. Which rule holds is unconfirmed.
- The issues timeline pages over issues, 20 by default and 100 at most. Follow `has_more` and `next_offset`. It records history only since Agile 1.7.1 was installed. Pass `issue_ids` and `include` as arrays, such as `{"include": ["initial", "final"]}`. They go out as `issue_ids[]` and `include[]` by default, as the help page writes them. Pass `fields[status_id]` as a query key, such as `{"fields[status_id]": "all"}`.
- `raw_request`'s own description names `agile_boards.json` as an example path. RedmineUP's help pages document no such route, and it is unconfirmed.

## Manage checklist items with RedmineUP Checklists

[RedmineUP Checklists](https://www.redmineup.com/pages/help/checklists) adds checklist items to issues. These recipes ran against Checklists Light 4.1.0, the free edition, on Redmine 6.1.7 and 7.0.4. When the server runs with `REDMINE_MCP_PLUGINS=checklists`, use [`checklists_update` and `issue_context`](#change-checklist-items-with-checklists_update) instead. The recipe is for a server without the setting.

### Turn it on

The permissions sit under Issue tracking in Roles and permissions.

- View checklist (`view_checklists`) reads items.
- Edit checklist items (`edit_checklists`) adds, changes, and deletes items, through the item routes, and through `checklists_attributes` when the role may also update the issue.
- Done checklist items (`done_checklists`) ticks items on the issue page. It also allows `checklists_attributes` on the issue, so a role that may update the issue can add, rename, and delete items with it too, not only tick them.

### Endpoints

| Task                       | Method   | Path                          | Query and body                                                                                                       |
| -------------------------- | -------- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| List an issue's items      | `GET`    | `issues/{id}/checklists.json` | Returns `checklists`, each with `id`, `issue_id`, `subject`, `is_done`, `position`, `is_section`, and the timestamps |
| Read an item               | `GET`    | `checklists/{item}.json`      | Returns `checklist` with the same fields                                                                             |
| Add an item                | `POST`   | `issues/{id}/checklists.json` | `{"checklist": {"subject": "Check the logs", "is_done": false}}`                                                     |
| Change an item             | `PUT`    | `checklists/{item}.json`      | `{"checklist": {"is_done": true}}`. Answers 204.                                                                     |
| Delete an item             | `DELETE` | `checklists/{item}.json`      | Answers 204.                                                                                                         |
| Create an issue with items | `POST`   | `issues.json`                 | `{"issue": {"project_id", "subject", "checklists_attributes": [{"subject": "First", "is_done": false}]}}`            |
| Change items on the issue  | `PUT`    | `issues/{id}.json`            | `{"issue": {"checklists_attributes": {"0": {"id": 7, "subject": "First", "is_done": true}}}}`                        |

### Sample call

```json
{
  "method": "PUT",
  "path": "issues/1.json",
  "body": {
    "issue": {
      "checklists_attributes": {
        "0": { "id": 7, "subject": "Check the logs", "is_done": true },
        "1": { "subject": "Tell the reporter", "is_done": false }
      }
    }
  }
}
```

### Pitfalls

- The issue's JSON has no items, even with `include=checklists`. Read them with `issues/{id}/checklists.json`.
- `POST checklists.json` with `issue_id` in the body answers 404, although the help page's examples post there. Add an item at the issue's path.
- On `issues.json`, `checklists_attributes` takes an array. On `issues/{id}.json`, it must be an object keyed by index, such as `{"0": {...}}`. An array there answers 500.
- In `checklists_attributes`, the plugin silently drops a change to an existing item, `is_done` included, unless the item carries its `subject` again. `_destroy` works without the subject. Items that the request leaves out stay as they were.
- An item with `"is_section": true` is a section header. It groups the items below it. When the plugin sets the issue's done ratio from its items, it leaves sections out.
- `"_destroy": true` on an item in `checklists_attributes` deletes it.
- In Light 4.1.0 the issue's history records no checklist change at all: adds, ticks, renames, and deletes, through either route, leave no journal entry. RedmineUP's help pages describe a PRO setting that logs them.
- In the [`no-delete` access mode](tools.md#access-modes), `raw_request` refuses `DELETE checklists/{item}.json` and any `_destroy` in `checklists_attributes`. The mode lets the agent add, change, and tick items, but not delete them.
- `issues_create` and `issues_update` refuse `checklists_attributes`, so items on the issue need `checklists_update` or `raw_request`.
- A `position` sent in `checklists_attributes` is stored as given. The plugin does not move the other items, so two items can share a place. A new item whose position is taken goes to the bottom.
- The plugin answers 204 to a change from a user without Edit checklist items and Done checklist items, and changes nothing.

## Read and create tickets with RedmineUP Helpdesk

[RedmineUP Helpdesk](https://www.redmineup.com/pages/help/helpdesk) turns issues into email tickets with a contact. These recipes follow RedmineUP's help pages. The plugin's help index names version 4.6.2, last updated 2026-12-08. Nobody ran them.

### Turn it on

- RedmineUP lists Helpdesk only as PRO, with no free edition.
- Turn on the Helpdesk module in the project.
- The Helpdesk permissions include View helpdesk tickets, Send a response to the contact, and Edit ticket info. The help pages name no permission for creating a ticket.

### Endpoints

| Task                            | Method | Path                               | Query and body                                                                                                            |
| ------------------------------- | ------ | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Read a ticket                   | `GET`  | `helpdesk_tickets/{issue_id}.json` | The help pages show no response.                                                                                          |
| Read a contact with its tickets | `GET`  | `contacts/{id}.json`               | `include=tickets`                                                                                                         |
| Create a ticket                 | `POST` | `helpdesk_tickets.json`            | `{"helpdesk_ticket": {"issue": {"project_id", "subject", "description"}, "contact": {"email", "first_name"}, "send_as"}}` |
| Reply to the contact by email   | `POST` | `helpdesk/email_note.xml`          | Documented only in XML. A JSON form is unconfirmed.                                                                       |

### Sample call

```json
{
  "method": "POST",
  "path": "helpdesk_tickets.json",
  "body": {
    "helpdesk_ticket": {
      "issue": {
        "project_id": "support",
        "subject": "Printer offline",
        "description": "Reported by phone."
      },
      "contact": { "email": "customer@example.com", "first_name": "Smith" }
    }
  }
}
```

### Pitfalls

- `"send_as": "auto_answer"` emails the contact. Leave it out to create the ticket without an email. The help page names no other value.
- Helpdesk finds an existing contact by `email`.
- The help page's examples pass `project_id` as an identifier such as `"support"` and as `"1"`.
- The help pages document the reply route only in XML, and a JSON form is unconfirmed. `raw_request` sends no XML, so it cannot use the documented form.
- The help pages document no route to change or delete a ticket.
- `contacts/{id}.json` belongs to the CRM plugin's API. The help pages do not say whether Helpdesk needs CRM.

## Sources

- additional_tags 4.7.0: [`wiki_page_patch.rb`](https://github.com/alphanodes/additional_tags/blob/4.7.0/lib/additional_tags/patches/wiki_page_patch.rb), [`config/routes.rb`](https://github.com/alphanodes/additional_tags/blob/4.7.0/config/routes.rb), [`additional_tags_controller.rb`](https://github.com/alphanodes/additional_tags/blob/4.7.0/app/controllers/additional_tags_controller.rb), [`additional_tags_issues_helper.rb`](https://github.com/alphanodes/additional_tags/blob/4.7.0/app/helpers/additional_tags_issues_helper.rb), [`issue_patch.rb`](https://github.com/alphanodes/additional_tags/blob/4.7.0/lib/additional_tags/patches/issue_patch.rb), [`init.rb`](https://github.com/alphanodes/additional_tags/blob/4.7.0/init.rb), and [`config/settings.yml`](https://github.com/alphanodes/additional_tags/blob/4.7.0/config/settings.yml).
- DMSF 4.1.3: [`config/routes.rb`](https://github.com/danmunn/redmine_dmsf/blob/v4.1.3/config/routes.rb), [`app/controllers`](https://github.com/danmunn/redmine_dmsf/tree/v4.1.3/app/controllers), [`after_init.rb`](https://github.com/danmunn/redmine_dmsf/blob/v4.1.3/after_init.rb), [`dmsf_folder.rb`](https://github.com/danmunn/redmine_dmsf/blob/v4.1.3/app/models/dmsf_folder.rb), and [`extra/api`](https://github.com/danmunn/redmine_dmsf/tree/v4.1.3/extra/api).
- RedmineUP Agile: the [help index](https://www.redmineup.com/pages/help/agile) for the version, date, and 2.0.0 changelog, [REST API Agile data](https://www.redmineup.com/pages/help/agile/rest-api-agile-data), [REST API Agile Sprint](https://www.redmineup.com/pages/help/agile/rest-api-agile-sprint), and [REST API issues timeline](https://www.redmineup.com/pages/help/agile/rest-api-issues-timeline).
- RedmineUP Checklists Light 4.1.0, from a public mirror of the release: [`init.rb`](https://github.com/jirutka/redmine_checklists/blob/v4.1.0/init.rb), [`config/routes.rb`](https://github.com/jirutka/redmine_checklists/blob/v4.1.0/config/routes.rb), [`checklists_controller.rb`](https://github.com/jirutka/redmine_checklists/blob/v4.1.0/app/controllers/checklists_controller.rb), [`checklist.rb`](https://github.com/jirutka/redmine_checklists/blob/v4.1.0/app/models/checklist.rb), [`issue_patch.rb`](https://github.com/jirutka/redmine_checklists/blob/v4.1.0/lib/redmine_checklists/patches/issue_patch.rb), and [`issues_controller_patch.rb`](https://github.com/jirutka/redmine_checklists/blob/v4.1.0/lib/redmine_checklists/patches/issues_controller_patch.rb). RedmineUP's [REST API Checklists](https://www.redmineup.com/pages/help/checklists/rest-api-checklists) and [How to allow non-admin users view and manage checklists](https://www.redmineup.com/pages/help/checklists/how-to-allow-non-admin-users-view-and-manage-checklists).
- RedmineUP Helpdesk: the [help index](https://www.redmineup.com/pages/help/helpdesk) for the version and date, [REST API Get Ticket Data](https://www.redmineup.com/pages/help/helpdesk/rest-api-get-ticket-data), [REST API Create ticket](https://www.redmineup.com/pages/help/helpdesk/rest-api-create-ticket), [REST API Send reply](https://www.redmineup.com/pages/help/helpdesk/rest-api-send-reply), and [Access management](https://www.redmineup.com/pages/help/helpdesk/access-management).
