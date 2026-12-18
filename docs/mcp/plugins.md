# Call Redmine plugins with `raw_request`

The typed tools cover Redmine itself. Plugins add their own REST routes and fields, and an agent reaches them with [`raw_request`](tools.md). This page gives one recipe for each of five common plugins: the endpoints, a sample call, and the pitfalls. Each sample is the tool's JSON arguments, as a client sends them.

## How each recipe was checked

| Plugin                                                                    | Version checked | Source                                    | Run through `raw_request`                                               |
| ------------------------------------------------------------------------- | --------------- | ----------------------------------------- | ----------------------------------------------------------------------- |
| [additional_tags](#read-and-set-issue-tags-with-additional_tags)          | 4.7.0           | Plugin source                             | Yes, on Redmine 7.0.4 with additionals 4.7.0 and PostgreSQL, 2026-12-18 |
| [DMSF](#manage-documents-with-dmsf)                                       | 4.1.3           | Plugin source and its `extra/api` samples | Yes, on Redmine 6.1.7 with SQLite, 2026-12-18                           |
| [RedmineUP Agile](#read-agile-data-and-sprints-with-redmineup-agile)      | 2.0.0           | RedmineUP's help pages                    | No                                                                      |
| [RedmineUP Checklists](#manage-checklist-items-with-redmineup-checklists) | 4.1.1           | RedmineUP's help pages                    | No                                                                      |
| [RedmineUP Helpdesk](#read-and-create-tickets-with-redmineup-helpdesk)    | 4.6.2           | RedmineUP's help pages                    | No                                                                      |

RedmineUP sends its free editions only to an email address, and its Helpdesk is sold only as PRO. So the RedmineUP recipes follow the vendor's help pages, at the version each help page states, and nobody ran them. Where those pages leave something out, the recipe says so.

## What `raw_request` can send

The recipes use only what the tool supports. These limits decide which plugin routes an agent can use.

- `method` is `GET`, `POST`, `PUT`, `PATCH`, or `DELETE`. `path` is relative to `REDMINE_URL`, with no leading slash.
- End the path in `.json`. Redmine accepts the API key only on its REST formats. Without the ending, the live runs got 401 or 406.
- `query` takes strings, numbers, booleans, and arrays of strings or numbers. An array goes out as `key[]=a&key[]=b` unless `array_format` says `comma` or `repeat`. A key such as `"fields[status_id]"` goes out as written.
- `body` is any JSON value, sent as `application/json`. Send a JSON object, not a string that holds JSON. A `GET` takes no body.
- The tool sends no XML and no binary body. A route that takes only XML, or a raw file upload, is out of reach.
- The tool asks for JSON and returns parsed JSON under `response`, or `null` for an empty body. Any other answer is an error, even when Redmine finished the work first. So a write whose answer is a redirect or an HTML page fails after it ran. A file download fails the same way.
- On a plugin route, the [access mode](tools.md#access-modes) checks only the method. `read-only` sends only `GET`, and `no-delete` refuses `DELETE`. A plugin route that deletes on a `POST` or `PUT` goes through in `no-delete`, as [Security model](security.md#what-limits-the-agent) explains. The recipes name each such route.
- A response over the [result budget](tools.md#result-size) comes back cut. Ask for smaller pages.

Every recipe also needs the REST API on, under Administration, Settings, API, and the project module that the recipe names.

## Read and set issue tags with additional_tags

[additional_tags](https://github.com/alphanodes/additional_tags) by AlphaNodes adds tags to issues and wiki pages. It needs the [additionals](https://github.com/alphanodes/additionals) plugin, Redmine 7.0.4 or later, and MySQL or PostgreSQL. additionals refuses to start on SQLite.

### Turn it on

- Issue tags and wiki tags are off by default. Check "Activate issue tags" and "Activate wiki tags" in the plugin's settings, under Administration, Plugins. The project needs the Issue tracking or Wiki module.
- Give roles the permissions under Issue tracking. Display issue tags (`view_issue_tags`) reads tags, Edit issue tags (`edit_issue_tags`) sets existing tags, and Create issue tags (`create_issue_tags`) also allows new ones.

### Endpoints

| Task                       | Method | Path                            | Query and body                                                                        |
| -------------------------- | ------ | ------------------------------- | ------------------------------------------------------------------------------------- |
| Read an issue's tags       | `GET`  | `issues/{id}.json`              | The issue carries `tags: [{id, name}]`. `issues_get` returns the field as well.       |
| Set an issue's tags        | `PUT`  | `issues/{id}.json`              | `{"issue": {"tag_list": ["backend", "urgent"]}}`. The list replaces every tag.        |
| Find issues with a tag     | `GET`  | `issues.json`                   | `tags=urgent`, or the long form `f[]=tags`, `op[tags]` set to `=`, `v[tags][]=urgent` |
| List tags with their count | `GET`  | `additional_tags.json`          | `type=issue` or `type=wiki`, and an optional `project_id`                             |
| Find wiki pages with a tag | `GET`  | `projects/{id}/wiki/index.json` | `tag=howto`                                                                           |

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

- With issue tags off, `issues/{id}.json` has no `tags`, the `tags` filter is ignored and returns every issue, and `additional_tags.json` answers 422 "Tag type is not provided or not supported". A `PUT` with `tag_list` still stores the tags. A missing `tags` field therefore does not mean the issue has none.
- Redmine drops `tag_list` without an error when the key lacks `edit_issue_tags`, or names a new tag without `create_issue_tags`. The rest of the update, such as `notes`, still saves, and the answer is 204. Read the issue again to check the tags.
- `tag_list` replaces the whole set. Send the tags to keep with the new one. `[]` removes every tag. A string such as `"alpha, beta"` splits at commas into two tags.
- `issues.json` lists no tags. Only `issues/{id}.json` carries them.
- `issues_update` refuses `tag_list` and `issues_list` refuses a `tags` filter, so both need `raw_request`.
- `additional_tags.json` needs `type`. Without it, the answer is 422.
- Wiki tags change only through the wiki form. Its `update_tags` route has no API, so `raw_request` cannot set them.

## Manage documents with DMSF

[DMSF](https://github.com/danmunn/redmine_dmsf) replaces Redmine's Documents module with folders, files, and revisions. Version 4.1.3 needs Redmine 6.0 or later. The live run used Redmine 6.1.7.

### Turn it on

- Turn on the DMSF module in the project.
- Give roles the DMSF permissions. `view_dmsf_folders` lists folders, and `view_dmsf_files` reads files and allows the `entries.json` route. `folder_manipulation` creates and edits folders. `file_manipulation` commits uploads, adds revisions, and copies or moves entries. `file_delete` deletes files.

### Endpoints

All paths are relative to `REDMINE_URL`. DMSF wraps each body in a root key, shown in the table.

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

- Two routes delete on a `POST`, so `no-delete` sends them. `dmsf/files/{id}/delete.json` moves a file to the trash, and with `commit=yes` deletes it for good. `entries.json` with `delete_entries` or `destroy_entries` does the same for many entries. The live run deleted a file for good this way in `no-delete` mode. Only `read-only` stops these routes. Keep `file_delete` out of the key's roles when the agent must not delete.
- `entries.json` answers with a redirect to an HTML page, so `raw_request` reports a 406 error. The copy, move, or delete has already happened. List the target folder to check, and do not repeat the call.
- `save.json` sets the parent from `dmsf_folder_id`. Without it, the folder moves to the project's root. `save.json` also clears the folder's role and user permissions unless the body repeats them under `permissions`. The live run saw both.
- `create.json` and `save.json` need `description`, even as `""`. Without it, Redmine answers 500.
- `total_count` in `dmsf.json` counts the entries on the page, not in the folder. With `limit: 1` in a folder of two, it is 1. Page with `offset` until a page holds fewer entries than `limit`.
- `ids` in `entries.json` are typed strings: `file-1`, `folder-2`, `file-link-3`, `folder-link-4`, or `url-link-5`. `dmsf.json` gives each node's `id` and `type`.
- `version_major`, `version_minor`, and `version_patch` of a revision sit beside `dmsf_file_revision`, not inside it. A revision without an upload keeps the last revision's content.
- A file's `content_url` downloads the content, which is not JSON, so `raw_request` cannot fetch it.
- A file revision spells its workflow state `dmsf_worklfow_state`.

## Read Agile data and sprints with RedmineUP Agile

[RedmineUP Agile](https://www.redmineup.com/pages/help/agile) adds boards, story points, and sprints. These recipes follow RedmineUP's help pages for version 2.0.0, last updated 2026-12-08. Nobody ran them.

### Turn it on

- Turn on the Agile module in the project.
- Reading sprints needs View issues. Creating, changing, and deleting them needs Manage sprints, which the help page marks as PRO.
- The issues timeline is PRO, as its help page says. The help pages do not say which edition has the Agile data or the sprint reads.

### Endpoints

| Task                       | Method   | Path                                        | Query and body                                                                                                                        |
| -------------------------- | -------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Read an issue's Agile data | `GET`    | `issues/{id}/agile_data.json`               | Returns `agile_data` with `id`, `issue_id`, `position`, `story_points`, `agile_sprint_id`                                             |
| Put an issue in a sprint   | `PUT`    | `issues/{id}.json`                          | `{"issue": {"agile_data_attributes": {"agile_sprint_id": 3}}}`                                                                        |
| List sprints               | `GET`    | `projects/{id}/agile_sprints.json`          | `name`, `status` (`open`, `active`, `closed`), `from`, `to`, `include_shared=1`, `limit` (25 by default), `offset`                    |
| Read a sprint              | `GET`    | `projects/{id}/agile_sprints/{sprint}.json` | `include=issues` adds its issues                                                                                                      |
| Create a sprint            | `POST`   | `projects/{id}/agile_sprints.json`          | `{"agile_sprint": {"name", "start_date", "end_date", "status", "sharing"}}`                                                           |
| Change a sprint            | `PUT`    | `projects/{id}/agile_sprints/{sprint}.json` | `{"agile_sprint": {"name": "New name"}}`                                                                                              |
| Delete a sprint            | `DELETE` | `projects/{id}/agile_sprints/{sprint}.json` | None                                                                                                                                  |
| Read issue history         | `GET`    | `agile/issues_timeline.json`                | `issue_ids` (up to 100), `fields[NAME]`, `from`, `to`, `mode` (`events` or `durations`), `include`, `count_only=1`, `limit`, `offset` |

### Sample call

```json
{
  "method": "GET",
  "path": "projects/agile/agile_sprints.json",
  "query": { "status": "active", "include_shared": 1, "limit": 10 }
}
```

### Pitfalls

- Requests take `status` and `sharing` as integers, and responses give them as strings. `status` is 0 open, 1 active, 2 closed. `sharing` is 0 none, 1 descendants, 2 hierarchy, 3 tree, 4 system.
- Changing a sprint answers 204, so the result is `{"response": null}`. Read the sprint to see it.
- A sprint's dates may not overlap another sprint in the project, unless one is shared or the plugin settings allow overlaps. A sprint with open issues cannot be closed. An unreadable date in the list query answers 422.
- The sprint help page says that deleting a sprint keeps its issues and only unlinks them. The 2.0.0 changelog says a sprint with issues cannot be deleted. Which rule holds is unconfirmed.
- The issues timeline pages over issues, 20 by default and 100 at most. Follow `has_more` and `next_offset`. It records history only since Agile 1.7.1 was installed. `issue_ids` goes out as `issue_ids[]` by default, as the help page writes it. Pass `fields[status_id]` as a query key, such as `{"fields[status_id]": "all"}`.
- `raw_request`'s own description names `agile_boards.json` as an example path. RedmineUP's help pages document no such route, and it is unconfirmed.

## Manage checklist items with RedmineUP Checklists

[RedmineUP Checklists](https://www.redmineup.com/pages/help/checklists) adds checklist items to issues. These recipes follow RedmineUP's help pages for version 4.1.1, last updated 2026-10-28. Nobody ran them.

### Turn it on

Give roles View checklist and Edit checklist items, under Issue tracking in Roles and permissions. The help pages do not say which edition has the REST API.

### Endpoints

| Task                       | Method | Path                          | Query and body                                                                                                 |
| -------------------------- | ------ | ----------------------------- | -------------------------------------------------------------------------------------------------------------- |
| List an issue's items      | `GET`  | `issues/{id}/checklists.json` | Returns `checklists`, each with `id`, `issue_id`, `subject`, `is_done`, `position`, `created_at`, `updated_at` |
| Add an item                | `POST` | `issues/{id}/checklists.json` | `{"checklist": {"subject": "New checklist item", "is_done": 0, "position": 1}}`                                |
| Change an item             | `PUT`  | `checklists/{item}.json`      | `{"checklist": {"subject": "Item_changed"}}`. The `.json` ending is unconfirmed.                               |
| Create an issue with items | `POST` | `issues.json`                 | `{"issue": {"project_id", "subject", "checklists_attributes": [{"subject": "First", "is_done": 0}]}}`          |

### Sample call

```json
{
  "method": "POST",
  "path": "issues/1/checklists.json",
  "body": { "checklist": { "subject": "Check the logs", "is_done": 0 } }
}
```

### Pitfalls

- The help page lists items with `issues/1/checklists.xml`. This recipe uses `.json`, as the `[format]` in the create call's heading allows. The JSON list is unconfirmed.
- The help page heads the create call with `issues/{id}/checklists`, but its examples post to `checklists.json` with `issue_id` in the body. This recipe uses the issue's path. Which one the plugin routes is unconfirmed.
- The help page changes an item with a `PUT` to `checklists/1`, with no ending. Redmine ignores the API key on such a path, so the recipe adds `.json`. Nobody confirmed that path.
- The help page writes `checklists_attributes` items in Ruby syntax, such as `"subject"=>"First"`. Send JSON objects, as the table shows.
- `issues_create` refuses `checklists_attributes`, so an issue with items needs `raw_request`.
- The help pages document no single-item read and no delete.

## Read and create tickets with RedmineUP Helpdesk

[RedmineUP Helpdesk](https://www.redmineup.com/pages/help/helpdesk) turns issues into email tickets with a contact. These recipes follow RedmineUP's help pages for version 4.6.2, last updated 2026-12-08. Nobody ran them.

### Turn it on

- RedmineUP lists Helpdesk only as PRO, with no free edition.
- Turn on the Helpdesk module in the project.
- The Helpdesk permissions include View helpdesk tickets, Send a response to the contact, and Edit ticket info. The help pages name no permission for creating a ticket.

### Endpoints

| Task                            | Method | Path                               | Query and body                                                                                                            |
| ------------------------------- | ------ | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Read a ticket                   | `GET`  | `helpdesk_tickets/{issue_id}.json` | The issue id. The help pages show no response.                                                                            |
| Read a contact with its tickets | `GET`  | `contacts/{id}.json`               | `include=tickets`                                                                                                         |
| Create a ticket                 | `POST` | `helpdesk_tickets.json`            | `{"helpdesk_ticket": {"issue": {"project_id", "subject", "description"}, "contact": {"email", "first_name"}, "send_as"}}` |
| Reply to the contact by email   | `POST` | `helpdesk/email_note.xml`          | XML only. `raw_request` cannot send it.                                                                                   |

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
- Helpdesk finds an existing contact by `email`, as the help page says.
- The help page's examples pass `project_id` as an identifier such as `"support"` and as `"1"`.
- The only documented reply route is `helpdesk/email_note.xml`, which takes an XML body. No JSON form is documented, so an agent cannot reply to a contact through `raw_request`.
- The help pages document no route to change or delete a ticket.
- `contacts/{id}.json` belongs to the CRM plugin's API. The help pages do not say whether Helpdesk needs CRM.

## Sources

- additional_tags 4.7.0: [`config/routes.rb`](https://github.com/alphanodes/additional_tags/blob/4.7.0/config/routes.rb), [`additional_tags_controller.rb`](https://github.com/alphanodes/additional_tags/blob/4.7.0/app/controllers/additional_tags_controller.rb), [`additional_tags_issues_helper.rb`](https://github.com/alphanodes/additional_tags/blob/4.7.0/app/helpers/additional_tags_issues_helper.rb), [`issue_patch.rb`](https://github.com/alphanodes/additional_tags/blob/4.7.0/lib/additional_tags/patches/issue_patch.rb), [`init.rb`](https://github.com/alphanodes/additional_tags/blob/4.7.0/init.rb), and [`config/settings.yml`](https://github.com/alphanodes/additional_tags/blob/4.7.0/config/settings.yml).
- DMSF 4.1.3: [`config/routes.rb`](https://github.com/danmunn/redmine_dmsf/blob/v4.1.3/config/routes.rb), [`app/controllers`](https://github.com/danmunn/redmine_dmsf/tree/v4.1.3/app/controllers), [`after_init.rb`](https://github.com/danmunn/redmine_dmsf/blob/v4.1.3/after_init.rb), and [`extra/api`](https://github.com/danmunn/redmine_dmsf/tree/v4.1.3/extra/api).
- RedmineUP Agile: [REST API Agile data](https://www.redmineup.com/pages/help/agile/rest-api-agile-data), [REST API Agile Sprint](https://www.redmineup.com/pages/help/agile/rest-api-agile-sprint), and [REST API issues timeline](https://www.redmineup.com/pages/help/agile/rest-api-issues-timeline).
- RedmineUP Checklists: [REST API Checklists](https://www.redmineup.com/pages/help/checklists/rest-api-checklists) and [How to allow non-admin users view and manage checklists](https://www.redmineup.com/pages/help/checklists/how-to-allow-non-admin-users-view-and-manage-checklists).
- RedmineUP Helpdesk: [REST API Get Ticket Data](https://www.redmineup.com/pages/help/helpdesk/rest-api-get-ticket-data), [REST API Create ticket](https://www.redmineup.com/pages/help/helpdesk/rest-api-create-ticket), [REST API Send reply](https://www.redmineup.com/pages/help/helpdesk/rest-api-send-reply), and [Access management](https://www.redmineup.com/pages/help/helpdesk/access-management).
