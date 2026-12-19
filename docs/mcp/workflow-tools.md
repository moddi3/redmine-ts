# Workflow tools in detail

Some behavior of the hand-written tools needs more than their descriptions. This page covers journal paging and diffs in `issue_context`, what `reference_data` leaves out, name matching in `people_find`, issue updates by name in `issues_propose_update` and `issues_apply_update`, local files, and the issue resource.

## Read an issue with `issue_context`

`issue_context` returns one issue with what an agent needs to work on it: the full description, the statuses it can move to, its relations and subtasks, its newest attachments, watchers, and its newest journals as readable changes. With the plugins setting naming `checklists`, it adds the issue's checklist, as [Read the checklist in `issue_context`](plugins.md#read-the-checklist-in-issue_context) describes. [MCP tools](tools.md#workflow-tools) lists every workflow tool.

### Page through the journals

`issue_context` returns the newest `journals`, 20 by default. It returns fewer when they do not all fit in the [result budget](tools.md#result-size) with the rest of the result. When it leaves older journals out, for either reason, `journals_before` is the id of the oldest journal on the page. For the next older page, call `issue_context` again with that `journals_before`. Repeat until `journals_before` is `null`. On each page, `journals_omitted` counts the older journals that the next pages return, and `journals_total` counts all journals. `journals_before` means the journals before that one in Redmine's order. For a journal the key cannot see, such as one deleted since, it means the journals with lower ids. To read one journal whole, with its notes and every change, call `text_read` with `redmine://issues/{issue_id}/journals/{journal_id}`, as [Resource templates](tools.md#resource-templates) describes.

A page with `journals_before` returns the issue as `{id, updated_on}`, with the journals and their counts, and leaves out the rest of the issue, because the first page carried it. `journals_after` returns only the journals newer than the one it names, in the same short form. Use it, for example, to check for replies after a note. For a journal the key cannot see, `journals_after` means the journals with higher ids. When those journals do not fit on one page, pass the page's `journals_before` with the same `journals_after` to get the rest. Any other call returns the whole issue.

A page holds at least one journal, so paging moves on even when the issue alone is over the budget. An epic with hundreds of subtasks can be that large, and so can an issue with a long text custom field. The first page then holds the issue and one journal, and goes over the budget by that much.

### Read only the discussion

Most journals on a busy issue have no notes. They record a status change, an edited description, or an added file. With `notes_only: true`, `issue_context` returns only the journals with notes, so a page holds the discussion. Each one keeps its `changes`, such as the status change made with a comment. A journal whose notes are only whitespace has no notes.

The flag changes which journals a page is cut from, and the counts that page them:

| Field              | Without `notes_only`                                                       | With `notes_only: true`                                                                  |
| ------------------ | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `journals`         | The newest journals after `journals_after` and before `journals_before`.   | The newest journals with notes in that range.                                            |
| `journals_omitted` | Older journals in the range that the next pages return.                    | Older journals with notes in the range that the next pages return.                       |
| `journals_before`  | The id of the oldest journal on the page, or `null` when none is left out. | The id of the oldest journal with notes on the page, or `null` when no note is left out. |
| `journals_total`   | Every journal on the issue.                                                | Every journal on the issue, with or without notes.                                       |
| `note`             | N in the issue page's `#note-N`, counted among every journal the key sees. | The same number, counted among every journal with or without notes.                      |

Pass `notes_only: true` again with `journals_before` or `journals_after` to page on through the notes. A page without the flag pages through every journal.

### Find the attachments

The first page lists the issue's attachments newest first, by `created_on` and then by id. It lists every attachment while the whole result fits the [result budget](tools.md#result-size), with every journal of the page, and every note and the description whole. When the whole result does not fit, the list is cut first, before any journal is left out. It then lists as many as fit in a quarter of the budget, 8,000 bytes by default, and one at least, so one file with a long description can take more than the quarter. The rest of the budget is for the issue and the journals, as [Get text that was cut](#get-text-that-was-cut) describes. Room that the journals leave unused does not go back to the list. `attachments_total` counts the issue's attachments, and `attachments_omitted` counts the older ones the list leaves out, 0 when it lists them all. `issues_get` with the issue's id and `include: ["attachments"]` returns all of them. Pages with `journals_before` or `journals_after` carry no attachments and no counts.

Each attachment comes as `{id, filename, filesize, content_type, description}`, with `description` left out when the file has none. The journal that attached a file names who attached it and when, as the next section describes. A user can upload a file that another user attaches later, so the file's own `author` and `created_on` name who uploaded it and when. `attachments_get` returns those for one file, and `issues_get` with `include: ["attachments"]` returns them for all of the issue's files. A file attached when the issue was created has no journal. The issue's `author` attached it when the issue was created, at `created_on`, unless the issue was copied with its files. A copied file keeps the author and date of the original.

### Read what changed

`issue_context` turns each journal detail into `{field, from, to}` with names, such as `{"field": "Status", "from": "New", "to": "In Progress"}`. It takes the names of statuses, trackers, and priorities from lists that the server keeps for 5 minutes. Over HTTP, each request fetches them again, as [Cancel a call](tools.md#cancel-a-call) explains. It takes the names of assignees, categories, versions, and projects from the issue's project, and fetches them only when a journal needs them. A lookup the key may not read leaves the raw id. A change that adds a file the issue still has also carries the attachment's id, such as `{"field": "File", "from": null, "to": "shot.png", "attachment_id": 123}`, so the journal is enough to call `attachments_download`. A file the issue no longer has carries no id, because it can no longer be downloaded. That holds for the change that removed it and for the earlier change that added it.

A change to the description whose old or new text spans lines or is longer than 350 characters comes as `{field, diff}` instead, such as `{"field": "Description", "diff": "@@ line 13 @@\n  13. Step 13\n- 14. Step 14\n+ 14. Step fourteen\n  15. Step 15"}`. A change to a custom field comes as a diff only when a value spans lines. The diff lists the changed lines, `-` for old and `+` for new, with one unchanged line around each run of changes. In each run, the removed lines come before the added ones. `N` in `@@ line N @@` is the number of the run's first line in the new text.

A line longer than 350 characters shows an excerpt of at most 350 characters, with `…` in place of each part it leaves out. Each changed line longer than 350 characters pairs with one line on the other side of its run, one to one. The pairs that share the most text at their start and end form first, and a tie goes to the earlier lines. A long line can get its second choice when a closer pair took its first. The excerpt shows 40 characters on each side of every place where the two lines differ. When that would leave out only one character before the line's start or end, the excerpt runs to the start or end instead. The excerpt stops at 350 characters only when those parts do not fit. When a `-` and a `+` excerpt in one run would still read the same, both excerpts also show where those two lines differ. When no room is left for that, the diff stops before the `+` line. Any other long line shows its start. A diff stops at 1000 characters, so a rewrite whose removed lines fill all 1000 shows only removed lines. A change whose diff leaves anything out also carries `journal_uri`, such as `redmine://issues/7/journals/41`. A `text_read` or a resource read of it returns that journal as Markdown, with every diff uncut and every line whole. The change carries no range, because the diff it shows is not a part of that text from one offset. CRLF and LF line breaks compare equal.

### Get text that was cut

`issue_context` returns descriptions and notes whole, and every attachment on the first page, while the result fits in the [result budget](tools.md#result-size). When the result does not fit, `issue_context` makes room in this order:

1. It cuts the attachment list to the newest files that fit in a quarter of the budget, as [Find the attachments](#find-the-attachments) describes. The next steps fill the rest of the budget, and the list stays cut even when they leave room.
2. It leaves out the oldest journals of the page, until the rest fits with long notes cut to their overview. The result says how many journals it left out.
3. It makes the notes of the journals that stay whole again, one at a time from the newest. Each note that still fits stays whole. A note that does not fit whole stays cut, and the next older note gets its turn.
4. It cuts a description longer than its overview when the description does not fit with the newest journal of the page. It then fills the page again by steps 2 and 3. With `journals` 0, or for an issue without journals, it cuts the description when the issue alone does not fit. When the result does not fit even with the description cut, it still cuts the description, because that makes the result smaller. The result then goes over the budget.

The description comes last because it states the task, and the next page returns the journals left out.

The overview of a text is its start. It takes an eighth of the result budget in bytes. At the default budget of 32,000 bytes, the overview takes 4,000 bytes. At the smallest budget of 1,000 bytes, it takes 125. The server counts these bytes in compact JSON, as it counts the [result budget](tools.md#result-size). A Latin letter takes 1 byte, and a Cyrillic letter takes 2. So the overview of a Russian note holds about half as many characters as the overview of an English one. The overview ends at a line break when one falls in its second half, so a Markdown or Textile line comes whole. It never ends inside a character.

A cut text is the first range of the whole text, as [Read long text in ranges](tools.md#read-long-text-in-ranges) describes. `notes` holds the overview, and `notes_range` beside it has `offset` 0, `next_offset` where the overview ends, and the `uri` `redmine://issues/{issue_id}/journals/{journal_id}/notes`. A cut description comes the same way, as `description` and `description_range` with the `uri` `redmine://issues/{issue_id}/description`. To read the rest, pass `uri`, `next_offset` as `offset`, and `hash` to `text_read`. The text it returns starts where the cut text ends. The result also links each cut text as a resource. A whole description carries `description_hash` instead, and whole notes carry `notes_hash`. Each holds the `hash` its range would carry. An empty text carries no hash.

A text stays whole when its range would take at least as many bytes as the part it replaces and the text's hash, counted as the [result budget](tools.md#result-size) counts them. A range takes about 150 bytes, and the hash field about 30. So at the default budget, a Russian note of 4200 characters can be cut, and an English note of 4100 plain letters stays whole.

### Link to a note

Each journal's `note` is its N in the issue page's `#note-N`, and the issue resource puts `#note-N` in each journal heading. Redmine numbers all journals of an issue before it hides some of them. It hides other users' private notes from a user who may not view them. It also hides a journal without notes when the user may not see any of its changes. Such a change can be a relation to an issue that the user cannot see or that someone deleted later, or a custom field the user cannot see. After a hidden journal, `note` is lower than Redmine's number. A relation to a deleted issue lowers `note` for an admin key too.

## Edit a long text with `text_edit`

`text_edit` changes part of a description, a journal's notes or a wiki page. The agent sends the text to find and the text to put in its place, and never the rest. So a change of one sentence in a description of 20,000 characters sends that sentence alone.

```json
{
  "uri": "redmine://issues/7/description",
  "hash": "3f9a1c0b7e22",
  "edits": [{ "old": "14. Step 14", "new": "14. Step fourteen" }],
  "comment": "Fixed step 14"
}
```

- `uri` names the text: `redmine://issues/{id}/description`, `redmine://issues/{id}/journals/{journal_id}/notes`, or `redmine://projects/{project_id}/wiki/{title}` with or without `?version=N`. The `uri` of a range names the same texts. Any other URI is refused with kind `invalid_input` and the words "not editable", such as one journal as Markdown or an attachment.
- `hash` is required. It is the hash of the text the agent read: a `<field>_hash` beside a whole text, the `hash` of a `<field>_range`, the `range.hash` of `text_read`, or the `hash` of the last `text_edit` of that text. [Read long text in ranges](tools.md#read-long-text-in-ranges) lists the fields.
- `edits` is a list of `{old, new, count}`. `old` is not empty. `count` is 1 by default.
- `comment` becomes the notes of the journal that records a description edit, in the same write. For a wiki page, it becomes the comment of the new version. A journal's notes have no place for it, so `comment` on them is refused with kind `invalid_input`.
- `seen_journal_id` is for a description only. It refuses the edit when the issue has journals the agent has not read, as [Refuse a write over journals you have not read](#refuse-a-write-over-journals-you-have-not-read) describes.

`text_edit` is a write tool in the `workflow` group. `read-only` does not list it. Its hints are those of a `PUT`, so its `idempotentHint` is `false`.

### How the edits match

Each edit applies to the text that the edits before it left. Its `old` must occur exactly `count` times in that text, and then each occurrence is replaced. `count` above 1 renames a term everywhere, such as `{"old": "staging", "new": "preview", "count": 7}`. The agent must count the occurrences in the whole text, not only in the part it read. The match is exact, letter for letter, with no change of case or spaces. CRLF and LF line breaks compare equal, in the text, in `old` and in `new`. Every carriage return, alone or before LF, counts as a line break, as Redmine reads it. When the text uses CRLF, the written text uses CRLF throughout. Otherwise it uses LF throughout. `text_edit` writes a description with CRLF in every case, because Redmine stores a description that way, so the returned `hash` matches the next read.

The edits apply all or none. When one is refused, nothing is written. Each refusal is an error result whose JSON names the edit by its index in `edits`:

| Kind                  | When                                                        | The JSON adds                                                                                                       |
| --------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `edit_not_found`      | `old` does not occur, for any `count`                       | `closest`: the lines most like `old`, as many as `old` has, numbered as a diff of `issue_context` numbers its lines |
| `edit_ambiguous`      | `count` is 1 and `old` occurs more than once                | `lines`: the line where each occurrence starts                                                                      |
| `edit_count_mismatch` | `count` is above 1 and `old` occurs another number of times | `lines`: the line where each occurrence starts                                                                      |

```json
{
  "kind": "edit_count_mismatch",
  "edit": 0,
  "detail": "edits[0].old occurs 5 times, at lines 4, 18, 40, 210, 388; count is 3. Nothing was changed.",
  "lines": [4, 18, 40, 210, 388]
}
```

`closest` starts with `@@ line N @@`, where N is the line of the text it shows first. Lines over 350 characters end with `…`, and `closest` stops at about 1000 characters. It is absent when no line of the text shares two characters in a row with the first line of `old` that is not blank. Occurrences that overlap, such as `aa` in `aaa`, count as `edit_ambiguous`. Edits that leave the text as it was are refused with kind `invalid_input`.

### What it returns

```json
{
  "uri": "redmine://issues/7/description",
  "hash": "a81d04c95f10",
  "total_length": 20114,
  "diff": "@@ line 13 @@\n  13. Step 13\n- 14. Step 14\n+ 14. Step fourteen\n  15. Step 15",
  "journal": { "id": 412, "note": 9 }
}
```

- `hash` and `total_length` describe the text after the edit. The next `text_edit` takes this `hash`, so a chain of edits needs no read between them.
- `diff` has the format of a description change in [Read what changed](#read-what-changed), cut to about 1000 characters.
- For a description, `journal` names the journal that records the edit, found as `issues_apply_update` finds one. With `seen_journal_id`, the result adds `seen_journal_id` and `unseen_after_write`. When the diff leaves anything out, `journal_uri` names that journal as Markdown with the whole diff. When the journal cannot be read back, both are absent, and the edit was saved all the same.
- For a wiki page, `version` is the new version, and `uri` names it, such as `redmine://projects/web/wiki/Install?version=5`.
- For a journal's notes, the result has no journal and no version. Editing notes adds no journal.

### Stale writes

Before it writes, `text_edit` reads the text again and compares its hash with `hash`. When they differ, it refuses with kind `text_changed`, as `text_read` does, and writes nothing. The JSON carries the current `hash`. The agent reads the text again and sends its edits against the new text. How much the check covers depends on the text, because Redmine offers a different guard for each:

| Text              | Guard                                                                                                                                                                       | Window between the read and the write                                                                                                                                                                                                      |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A wiki page       | The write sends `version`: the one in `uri`, or the one the read found. Redmine answers 409 when the page has a newer version, and `text_edit` refuses with `text_changed`. | None. Redmine checks and saves in one request.                                                                                                                                                                                             |
| A description     | The hash check, and with `seen_journal_id` the journal check. Redmine does not return the issue's `lock_version` over REST, so the write cannot carry it.                   | A save that lands between the read and the write is replaced. `text_edit` then finds it in the journal of its own write and returns it as `overwrote: {diff}`, the change it replaced, in the same diff format. It does not undo anything. |
| A journal's notes | The hash check. Redmine keeps no version of a journal and answers every write with 204.                                                                                     | A save that lands between the read and the write is replaced, and nothing reports it.                                                                                                                                                      |

A wiki page with `?version=N` that is no longer the newest is refused with `text_changed`, because Redmine answers 409.

### Access modes

In `no-delete`, an edit that leaves a journal's notes blank is refused with kind `access_denied` before anything is written, as `journals_update` refuses blank notes. Blank notes delete a journal without changes on some Redmine versions and hide it on others. In `full`, such an edit is written. A description or a wiki page may become empty in any mode that writes.

### The hidden key

Tool results show `[hidden by @redmine-ts/toolkit]` in place of the server's own credential, as [API keys](security.md#api-keys) describes. The hashes in them are hashes of that hidden text.

- `text_edit` compares `hash` with the hash of the hidden text, so the hash of any read tool matches.
- `text_edit` matches each `old` against the hidden text, so matching sees only the placeholder.
- The counts, `lines`, `closest`, `diff` and the kind of each refusal come from the hidden text. None of them depends on the credential.
- `text_edit` refuses an edit whose `old` or `new` holds the placeholder with kind `invalid_input`, before anything is read.
- `text_edit` refuses an edit with kind `invalid_input` when an occurrence of `old` overlaps the placeholder.
- `text_edit` refuses the edits with kind `invalid_input` when `new` and the text beside it would form the placeholder.
- `text_edit` refuses the edits with kind `invalid_input` when hiding one of the server's credentials forms another in the text. Two tokens of one `BearerSource` can do that. It could not tell their placeholders apart.
- So no edit can match into the credential or change it. Each of these refusals writes nothing.
- `text_edit` reads the text for the write with the credential left in, and puts each credential back where its placeholder stands. Redmine keeps the credential unchanged.
- `text_edit` leaves the credential in a successful response only. An error response hides it, as every other response does.

## Map names to ids with `reference_data`

`reference_data` returns the names an agent maps to ids before it writes: issue statuses, trackers, priorities, time entry activities, the current user, and, for an admin key, every custom field definition. With `project_id`, it adds `project`, with the project's trackers, issue categories, versions, members with their roles, issue custom fields, and enabled modules.

`project.versions` holds the open versions, because Redmine 6.1 and 7.0 refuse a closed or locked version as an issue's target version with a 422. `versions_not_open` counts the closed and locked versions left out. Pass `all_versions: true` to get them too. `versions` is `null` when the key may not read the versions, with the reason in `project.unavailable`, and then `versions_not_open` is absent.

`project.members` holds every member with their roles, or none. A part of the member list would not answer a lookup by name, so the tool never returns a part. `members` is `null` with `members_total` and `members_note` in two cases. The first is a project with more than 500 members, more than the tool reads. The second is a member list that does not fit the [result budget](tools.md#result-size), as the next paragraphs describe. `members_note` names `memberships_list`, which pages through every member and group with their roles, and `people_find`, which finds a person's id and login by name. `people_find` also searches only the first 500 members. When the key may not read the members, `members` is `null` with the reason in `project.unavailable`.

The result comes whole while it fits the budget. Otherwise the tool sets every list in the table below to its least. The members become `members_total` and `members_note`, and any other list becomes none with an `_omitted` count. Then each list takes back what fits, the smallest list first. A list comes back whole if it fits, without its count. Otherwise it takes back as many entries as fit, with an `_omitted` count of the rest. The members come back whole or not at all. A list that does not fit stays cut, or none with its count, even when a larger list after it comes back whole in the bytes left. More than one list can be left cut or replaced by a count. With an admin key and a budget of 8,000 bytes, a project with 500 members, 300 open versions, and 60 categories gets its members as a count and its versions cut.

A list's size is the bytes its entries add to the result, counted as the budget counts them. Lists of the same size take back their entries in the order of this table, so the members, first in it, come back before a list of the same size. The same input always gives the same result.

| List                          | Entries kept                                                                                 | Count of the rest                            | Call that returns the rest                             |
| ----------------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------ |
| `project.members`             | All or none                                                                                  | `project.members_total`, with `members_note` | `memberships_list`, or `people_find` for one person    |
| `project.issue_custom_fields` | The first, in Redmine's order                                                                | `project.issue_custom_fields_omitted`        | `projects_get` with `include: ["issue_custom_fields"]` |
| `project.issue_categories`    | The first, in Redmine's order                                                                | `project.issue_categories_omitted`           | `issue_categories_list`                                |
| `project.versions`            | The newest, the last in Redmine's order                                                      | `project.versions_omitted`                   | `versions_list`                                        |
| `custom_fields`               | Each field that fits, in Redmine's order. A field too large to fit is skipped, not the rest. | `custom_fields_omitted`                      | `custom_fields_list`                                   |

Redmine 6.1 and 7.0 list a project's versions by id, oldest first, a version shared from another project among them, which a contract test checks. A cut version list keeps the last of them, as `issue_context` keeps the newest journals and files, because a new issue usually targets a coming release. A custom field with thousands of possible values can take more bytes than every other field together, so the tool skips a field that does not fit and keeps the fields after it that do. Categories and issue custom fields have no age that matters to a write, so they keep the order Redmine gives them.

Each `_omitted` field appears only when the tool cuts its list. It comes right after its list, except that the version counts both follow `versions`, as `versions_not_open` and then `versions_omitted`. `members_total` and `members_note` come right after `members`. The fields keep the order of the output schema whatever the tool cuts. `versions_omitted` counts the versions left out of `versions` for the budget: open versions without `all_versions`, and versions of every status with it. `versions_not_open` counts the closed and locked versions left out without `all_versions`, whatever the budget.

The tool sets a list to its least only when that makes the result smaller. A short member list stays when `members_total` and `members_note` would take as many bytes as the members or more, and a list stays whole when its `_omitted` count would take as many bytes as its entries or more. The statuses, trackers, priorities, time entry activities, current user, notes, and the project's own trackers and modules are never cut. So a budget smaller than those fields is passed, and the result is then as small as the tool can make it. On the contract-test servers 6.1 and 7.0 on 2026-12-03, a key that is not an admin's got 1,616 bytes for a project with two members and no open versions at the 1,000-byte minimum. The tool cut its two issue custom fields and kept the members, because their count and note would take more bytes.

## Find people

An `@login` mention needs the person's login. `users_list` would find it by name, but Redmine answers `users_list` only for an admin key. `people_find` searches the people that a project or an issue involves. Any key that can see those people may read them:

- With `project_id`, the project's members.
- With `issue_id`, the members of the issue's project, and the issue's author, assignee, watchers, and the users of its journals.

Each match comes as `{id, name, login, match, found_as}`. `name` is the name as Redmine shows it, in the users display format set under **Administration**, **Settings**, **Display**. `found_as` lists where `people_find` found the person: `member`, `author`, `assignee`, `watcher`, or `journal`. A person on the issue without `member`, such as an admin or someone who left, is not a member of its project now.

Matching works on words. Case, accents, and other marks do not count, so `семен` finds Семён and `jose` finds José. Letters with no mark to drop match their Latin spelling, so `lukasz` finds Łukasz and `strauss` finds Strauß. Punctuation splits words, except an apostrophe. The apostrophes `'`, `’`, and `ʼ` match each other. Each word of `name` pairs with a different word of the person's name, in any order, so `petrov ivan` finds Ivan Petrov. A word may be the start of one, so `Iv Pet` finds him too, but `van` does not. A Latin spelling does not find a name in Cyrillic, or the other way round. A name in a script without spaces matches only from its start.

`match` says how the person matched:

- `exact` means each word of `name` is a whole word of the person's name, such as `Petrov` for Ivan Petrov.
- `prefix` means each word of `name` is a whole word or the start of one, such as `Iv Pet` for Ivan Petrov.
- `partial` means the name as Redmine shows it holds less than `name`. Each of its words is a word of `name` or the initial of one. So `Ivan Petrov` finds someone shown as Ivan P., I. Petrov, or Ivan, and `Ivan Ivanovich Petrov` finds Ivan Petrov. When the shown name has as many words as `name`, a word of `name` may also start one of them, so `Iv Petrov` finds Ivan P.

A partial match may be someone else, so `people_find` returns partial matches only when no user matched better. The best matches come first: the same words, then whole words of a longer name, then starts of words, then partial matches. People on the issue come before the other members, and ties go by name.

`people_find` matches the names that Redmine shows. Under the `username` display format, Redmine shows logins, so search by login. Under `lastnamefirstname`, Redmine runs the last and first name together, so search by the last name or its start.

`people_find` leaves groups out, because a mention names a user. It still matches a user who is a member only through a group, because Redmine gives each user of a member group a membership of their own. An issue's assignee may be a group, and a group may watch an issue without being a member. `users_get` answers 404 for a group. So for a watcher or assignee that `users_get` does not find, `people_find` calls `groups_get`, drops the group, and looks up the next match in its place. A group the key may not see stays, with `login: null`.

`people_find` makes at most 26 calls. One call reads the issue. At most 5 calls read pages of members, which is 500 members. At most 20 calls look up matches, best first. A lookup calls `users_get`, or `groups_get` for a watcher or assignee that `users_get` does not find. With its default settings, the SDK retries each call up to twice on a 429, 502, 503, or 504 status, a network error, or a timeout. So `people_find` sends at most 78 requests. It returns at most 10 matches, and `more` counts the matches it did not look up. Ten groups that watch the issue can use up the 20 lookups. Then fewer than 10 matches come back while `more` is above 0, and `unavailable` says so. In a project of more than 500 members, `unavailable` says that `people_find` did not search the rest, and `memberships_list` pages through all of them.

`users_get` returns the login to any key that may see the user. A key that is not an admin's sees only active users, and, depending on its roles, only users in the projects it can see. For a user the key may not see, `login` is `null`, and `unavailable` names the user's id. Redmine resolves a mention from that key to the same users, so the mention would not reach them either. With an admin key, a locked user comes with `locked: true`, because Redmine notifies no locked user of a mention.

Redmine shows the issues and journals of a deleted user as its Anonymous user's, which has no login. `people_find` returns the Anonymous user with `login: null`, and `unavailable` says why. A key that is not an admin's gets 404 from `users_get` for it, as for a user it may not see.

A key whose role may not view watchers gets no watchers, and `unavailable` says so. When the key may not read the members of the issue's project, `people_find` searches the issue's people alone and says so in `unavailable`. When a page of members after the first fails, it searches the members it read before that page, and `unavailable` says how many. With `project_id`, a failed first page is an error.

## Propose an issue update by name

`issues_propose_update` takes an update to one issue by names and returns what it would change. It sends no write, so every access mode lists it. It takes `issue_id` and any of `status`, `tracker`, `priority`, `assignee`, `target_version`, `category`, and `custom_fields`, which maps field names to values. `assignee` and a user custom field also take a user id, as a number. `assignee`, `target_version`, and `category` take `null` to clear them, and a custom field takes `null` or `""`. An array sets a field that takes several values. `subject` and `notes` pass through to `changes` as given, and a new `subject` also shows in `diff`.

```json
{
  "issue_id": 4812,
  "status": "In Progress",
  "assignee": "petrov",
  "custom_fields": { "Severity": "Major" }
}
```

The result holds:

| Field                | What it holds                                                                                                                                                                                                                                                                       |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `issue`              | `{id, subject, project}`.                                                                                                                                                                                                                                                           |
| `diff`               | One `{field, from, to}` for each field that changes. Each value is `{id, name}`, and a person also has `login`. A custom field adds `custom_field: {id, name}`. A new subject shows as `{field: "subject", from, to}` with the two texts. A field that keeps its value is left out. |
| `picks`              | The person picked for each user field, with `field` (`assignee` or `custom_field`), `custom_field: {id, name}` for a custom field, `given` (the value in the update), `id`, `name`, `login`, and `by`: `me`, `id`, `login`, `name`, or `partial`.                                   |
| `refusals`           | The names that could not be resolved. Empty when every name was.                                                                                                                                                                                                                    |
| `changes`            | The fields that change, as `issues_update` takes them, such as `{status_id: 2, assigned_to_id: 10}`. Send them only when `refusals` is empty.                                                                                                                                       |
| `custom_fields_from` | `definitions` or `issue`, when the update names a custom field. The next section explains both.                                                                                                                                                                                     |
| `more_members`       | `true` when the project has more than 500 members. Only the first 500 were searched.                                                                                                                                                                                                |

A diff entry for the assignee names who was picked:

```json
{
  "field": "assignee",
  "from": { "id": 12, "name": "Anna Smith" },
  "to": { "id": 10, "name": "Ivan Petrov", "login": "ipetrov" }
}
```

### How names match

The status, tracker, priority, target version, category, and custom field values follow one rule:

1. A name equal to the given one is taken. Case, accents, and word order do not count, as in [`people_find`](#find-people).
2. Without one, a name whose words the given words match, whole or by their start, is taken when it is the only one. `Prog` takes In Progress.
3. Several matches are refused with kind `ambiguous` and every candidate. `Hi` is ambiguous between High and Higher.
4. No match is refused with kind `unknown` and the valid names.

Each name is matched among the values the issue can take. The tracker comes from the project's trackers, the target version from its open versions, and the category from its categories. The status comes from all statuses, and then it is checked against the statuses that Redmine's workflow lets this user move the issue to. A status outside them is refused with kind `transition_not_allowed` and the allowed statuses. A status equal to the issue's own changes nothing.

```json
{
  "field": "status",
  "given": "Closed",
  "kind": "transition_not_allowed",
  "allowed": [{ "id": 2, "name": "In Progress" }]
}
```

### How people match

The assignee and the values of user custom fields are people. `issues_propose_update` searches the users among the first 500 members of the issue's project, which it reads as `reference_data` does:

1. A number is a user id. A member with that id is taken. An id of a user who is not a member is refused with kind `unknown`. In a project of more than 500 members, an id past the members searched is taken, and Redmine checks the membership on the write.
2. `me` is the key's user. When that user is not a member of the project, `me` is refused with kind `not_member`. In a project of more than 500 members, `me` is taken even when the user is not among the members searched, and the result has `more_members: true`. Redmine then answers 422 if the user is not a member.
3. An exact full name or an exact login is taken when it names one member. An admin key finds logins through `users_list`, and reads up to 500 users whose login, name, or email holds the given word. Another key reads each member's login with `users_get`, so it reads logins only in a project of up to 25 members.
4. When the logins could not all be read, a one-word name could be another member's login. So it is refused with kind `login_unchecked`, which lists the members whose name matches, each with id and login, and the caller passes one's id. When none matches, `people_find` returns ids by name. The logins go unread in a project of more than 25 members with a key that is not an admin's. With an admin key, they go unread when more than 500 users match before the login, or when the login belongs to a user past the 500 members searched. A name with a space resolves as usual, because a login holds no space. A candidate whose own login is the given word is taken, because no one else has that login. So under the `username` display format, where Redmine shows logins as names, a login still resolves.
5. When the exact matches name two or more members, the name is refused with kind `ambiguous` and every candidate, each with name and login. Two members with the same full name are refused this way. So is a full name that is another member's login.
6. Without an exact match, the only member whose name matches in part is taken.
7. Several partial matches are refused with every candidate, each with name and login.
8. No match is refused with up to 25 members by name, and `more` counts the rest.

```json
{
  "field": "assignee",
  "given": "Ivan",
  "kind": "ambiguous",
  "candidates": [
    { "id": 10, "name": "Ivan Petrov", "login": "ipetrov" },
    { "id": 11, "name": "Ivan Sidorov", "login": "isidorov" }
  ]
}
```

Groups are not matched. Locked users are skipped, because Redmine refuses them as assignees. An admin key sees that a user is locked, and Redmine hides locked users from another key, so the tool skips them too. So a locked "Anna" gives way to an active "Anna Smith". A login is checked only when the given name has no space.

### Custom fields with and without an admin key

Redmine lists custom field definitions only to an admin key. So the tool reads custom fields in one of two ways, and `custom_fields_from` says which one ran:

| `custom_fields_from` | Key        | Field names                                      | Values                                                                                                                                              |
| -------------------- | ---------- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `definitions`        | An admin's | Matched against the issue's own `custom_fields`. | Matched by name against the field's possible values, its project's versions, or its project's members, by the field's format. Others pass as given. |
| `issue`              | Any other  | Matched against the issue's own `custom_fields`. | Passed as given, with `name: null` in the diff. Redmine answers 422 to a wrong value on the write.                                                  |

A field the issue does not show, such as one its tracker lacks, is refused with kind `unknown` and the issue's fields. Several values for a field that takes one are refused with kind `not_multiple`. Two names for the same field, such as `Severity` and `severity`, are refused with kind `duplicate`, and `same_as` holds the name given first.

## Apply an issue update by name

`issues_apply_update` writes an update to one issue given by names. It takes the input of [`issues_propose_update`](#propose-an-issue-update-by-name), and it maps and checks every name the same way. It sends `subject` as the new subject and `notes` as a journal entry. It does not send notes that are only whitespace, as Redmine would add no journal for them. The `no-delete` and `full` modes list it, and `read-only` refuses it before it sends any request.

When any name is refused, it writes nothing and returns an error result with `isError: true`. The message names every refused name with its candidates or allowed values, and the error's JSON holds `kind: "names_refused"` and the same `refusals` that `issues_propose_update` returns:

```text
Nothing was changed on issue 7. status: "Closed" is a status the workflow does not allow. Allowed: "In Progress" (2). assignee: "Ivan" matches several: "Ivan Petrov" (ipetrov, 10), "Ivan Sidorov" (isidorov, 11). Pass names from these lists. people_find returns the ids of people by name.
```

When every name resolves, it sends one `issues_update` with the ids, `subject` and `notes`, and sends none when nothing changes. It returns `{message, ok, issue, diff, not_applied, unverified, picks, journal, custom_fields_from, more_members}`, and `seen_journal_id` and `unseen_after_write` when the call passed `seen_journal_id`, and `diff` shows a new subject as `issues_propose_update` does. `journal` is `{id, note}`, the journal that holds the notes, as `issues_transition` returns it. The message adds "Pass names from these lists." when a refusal lists names, and leaves it out for kinds such as `not_multiple`. It adds "people_find returns the ids of people by name." when a refusal is of a person, because the assignee and user custom fields take a user id.

### Check what Redmine applied

Redmine can answer success and still drop a change. It drops a status the workflow no longer allows, such as when someone closed the issue just before the write, or when the same update changes the tracker to one that forbids the status. It also drops a field that the workflow makes read-only for the user, and the subject, tracker, or priority without the "Edit issues" permission. It drops the notes when the key's role lacks the "Add notes" permission, such as a role that may only edit its own issues.

So after the write, the tool reads the issue once, in the read that finds the journal. `diff` keeps the changes the issue shows. `not_applied` lists the others, each with the value asked for and the one the issue has, and `message` leads the result with them. `issue.subject` comes from that read. When notes were sent, the tool looks for a journal that the key's user added with them since the write. With none, `not_applied` lists `{"field": "notes", "wanted": "..."}`, with no `actual`. With one, `journal` names it. With two, as when the same user sent the same notes at the same time, the notes were saved, but `journal` is absent, because the tool cannot tell which journal is this update's.

```json
{
  "message": "Saved, but Redmine did not apply: status (is \"Closed\").",
  "ok": true,
  "diff": [],
  "not_applied": [
    {
      "field": "status",
      "wanted": { "id": 2, "name": "In Progress" },
      "actual": { "id": 5, "name": "Closed" }
    }
  ],
  "journal": { "id": 812, "note": 4 }
}
```

`ok` is `true` when Redmine applied at least part of the update: a change in `diff`, or the notes. Sending the update again would then add the notes twice. `ok` is `false` when Redmine answered success but applied none of it. `message` then starts "Redmine answered success but applied none of the update", and `not_applied` lists every change and the notes.

When the issue cannot be read back, the result has `unverified: true`, and `diff` lists what was sent, unchecked. When the journals cannot be read before or after the write, the result has `unverified: true` too, and `message` says the notes are unchecked. `ok` is then `true`, because Redmine answered success.

Redmine still checks the values on the write. Without an admin key, a custom field value passes unchecked, and Redmine answers 422 to a value the field does not take. The result is then an error with Redmine's messages, as for the other write tools, and Redmine changes nothing.

## Refuse a write over journals you have not read

Someone can comment on an issue, change its status, or reassign it between the agent's read and its write, and Redmine writes the change anyway. `issues_update`, `issues_apply_update`, `issues_transition`, and `text_edit` on a description take `seen_journal_id` to refuse such a write. It is the id of the newest journal the agent read, from `issue_context` or `issues_get` with journals, or `0` when the issue had none. Each tool's description asks for it. Without it, the tools write as before.

```json
{ "issue_id": 7, "status": "Resolved", "notes": "Fixed in 2.4.1.", "seen_journal_id": 812 }
```

- The tools pass the id to the SDK as `expect: { last_journal_id }`, so the write first reads the issue's journals. [Refuse an update over journals you have not read](../sdk/writes.md#refuse-an-update-over-journals-you-have-not-read) describes that read, what it costs, and the changes it cannot see.
- `text_edit` compares the journals of the read it already makes, so the check adds no request. For a journal's notes or a wiki page, it refuses `seen_journal_id` with kind `invalid_input` before it reads anything.
- `read-only` refuses each of these tools before any request.
- With notes, the tools skip the read before the write that finds the journal of the notes. The check found no journal above `seen_journal_id`, so a journal of the key's user above it that holds the notes is this write's.

### What a refusal holds

A visible journal with a higher id refuses the write, and so does a `seen_journal_id` that names no journal of the issue that the key's user can see. Nothing is written. The result is an error, and its JSON has the kind `unseen_journals`:

```text
Nothing was written to issue 7. It has 1 journal newer than 3. Read them, decide again, and pass seen_journal_id 8 to write.
```

```json
{
  "kind": "unseen_journals",
  "reason": "journals_since",
  "issue_id": 7,
  "seen_journal_id": 3,
  "newest_journal_id": 8,
  "journals": [
    {
      "id": 8,
      "note": 2,
      "user": "Ivan Petrov",
      "created_on": "2026-12-18T10:08:00Z",
      "notes": "Already fixed in 2.4",
      "private_notes": false,
      "changes": [{ "field": "Status", "from": "New", "to": "In Progress" }]
    }
  ]
}
```

- `reason` is `journals_since` when a journal has a higher id. It is `journal_unknown` when `seen_journal_id` is not 0 and names no visible journal of the issue, such as a journal whose notes someone emptied. The message then says that the id counts as stale.
- `journals` lists the journals above `seen_journal_id`, oldest first, each as `issue_context` lists a journal, with names in place of ids and the notes whole. A journal of the key's user also carries `own: true`. The tool reads the issue once more for these names, so a refusal sends one request more than the check.
- `journals` stays within the [result budget](tools.md#result-size). When the journals do not all fit, the tool keeps the oldest that fit and sets `journals_omitted`, and the message names `issue_context` with `journals_after` for the rest. A journal whose notes alone pass the budget leaves `journals` empty.
- The notes show the placeholder in place of the server's credential, as every result does.
- A conflict that Redmine answers, a 409 or a 422 with `lock_version`, keeps its own message.

### What a write returns with it

The check and the write are two requests, so a journal can land between them. After a write with `seen_journal_id`, the tool reads the journals back, in the read it makes after every write, and its result adds two fields:

- `seen_journal_id` is the newest journal id after the write. The next write passes it.
- `unseen_after_write` lists the ids of the journals above the `seen_journal_id` sent that are not this write's own. Read them with `issue_context` and `journals_after` before the next write. The field is absent when there are none.

The tool knows its own journal by the notes, and `text_edit` by its description change. Without notes, the one journal of the key's user above `seen_journal_id` is the write's own. With private notes and a field change, Redmine saves the change as a journal of its own, just before the notes and with their time, and the tool counts it as the write's own too. When it cannot tell, such as with two such journals, it lists both. When the read back fails, both fields are absent, and the write was saved all the same.

## Attach and save files

To attach files, call `attachments_upload`, then pass the references in `uploads` of the create or update tool. `issues_create`, `issues_update`, `news_create`, `news_update` and `wiki_update` return the files they attached in `attachments`, with the ids that `attachments_download` takes, so you need not read the record again. They name any upload that Redmine dropped in `not_attached`. An upload dropped for its new `filename` attaches when you send it again without `filename`, to `issues_update`, `news_update` or `wiki_update`. `files_create` returns its one file in `attachments`, and Redmine answers 404 when it drops the file. [Results](tools.md#results) says how each tool finds the files, which tools read the record after the write, and when they refuse an entry. The generated tools take references in `uploads`, never file content, so their schemas stay small. Redmine keeps an upload that no record takes until an admin prunes it, so upload only what you attach.

`attachments_upload` takes `files`, a list of 1 to 20 entries, and returns `{uploads}`, one reference for each entry in the same order. Each entry gives `filename` and one of `content_text`, `content_base64`, or `path`. With `path`, `filename` defaults to the last segment of the path. Each file may be at most 5 MiB. The server checks every entry before it sends anything, so a bad entry, such as a missing file or invalid base64, fails the call with its index, such as `files[2]`, and nothing is sent. It then sends the files to Redmine one at a time, in order. Over `--http`, the base64 content of all entries shares one request body of at most about 6.7 MiB, enough for one 5 MiB file. [Security defaults](http-server.md#security-defaults) lists that limit.

When Redmine refuses a file after it stored earlier ones, the call fails and sends none of the files after it. Its error data has `kind: "upload_stopped"`, `uploads` with the references of the files Redmine stored, and `failed` with the index of the file that failed and Redmine's error. The message tells the agent to attach those references and to call `attachments_upload` again with the files from the failed index on, so no file is stored twice. When the first file fails, the error is Redmine's own, as for any other tool.

To show an image in the notes, refer to a file attached to the issue by its filename, in the syntax that the server renders. The file can be one you upload with the note or one already on the issue. CommonMark takes `![](shot.png)` and Textile takes `!shot.png!`. Each syntax in the wrong format shows as raw text. The REST API does not report which one the server uses. Without [`REDMINE_MCP_TEXT_FORMATTING`](#name-the-text-format), the description of `attachments_upload` tells the agent to copy the syntax of the issue's notes or description, which `issue_context` returns as written. When they have no formatting, it tells the agent to use CommonMark. A new Redmine 6.1 or 7.0 uses CommonMark, but a server upgraded from an older version keeps Textile unless an admin changed it. In both syntaxes, write a space in a filename as `%20`, `(` as `%28`, and `)` as `%29`, such as `![](my%20shot%20%281%29.png)` for `my shot (1).png`.

On 2026-12-04, Redmine 6.1.6 and 7.0.3 set to CommonMark showed `![](shot.png)`, `![](my%20shot%20%281%29.png)`, `![](shot%281%29.png)`, and `![](снимок.png)` in notes as the attached images. They showed `![](my shot (1).png)` and `!shot.png!` as raw text. No server here is set to Textile, so the Textile forms went through Redmine's own Textile formatter, run inside the same 6.1.6 and 7.0.3 servers on notes that were never saved. It showed `!shot.png!`, `!my%20shot.png!`, and `!my%20shot%20%281%29.png!` as the images. It showed `!my shot.png!`, `!shot (1).png!`, `!shot%20(1).png!`, and `!shot(1).png!` as raw text.

`attachments_download` returns an image up to 1 MB as image content, and a text file up to 5 MiB as text. A text over the [result budget](tools.md#result-size) comes as its first range in `text`, with `text_range` beside it, and `text_read` pages the rest, as [Read long text in ranges](tools.md#read-long-text-in-ranges) describes. So a large log can be read without a files directory. `text_read` with `from_end: true` returns the end of the log, where an error usually is. Any other file, and a text over 5 MiB, returns its metadata and a note. The server checks the size Redmine reports before it downloads anything. With a files directory, the note names `attachments_save`.

`REDMINE_MCP_FILES_DIR` names the one local directory the server may use. With it set, `attachments_upload` accepts `path`, a file in that directory, given relative to the directory or as an absolute path. The server also lists `attachments_save`. It saves an attachment in that directory under a name that never replaces an existing file, such as `build (1).log`, and returns the absolute path. The description of `path` names the directory with its symlinks resolved, as do the paths that `attachments_save` returns. The errors for a path that does not exist in the directory, or that resolves outside it, name the directory the same way.

A path must resolve inside the directory once the server follows its symlinks. Before it reads or sends anything, the server refuses `../secret`, an absolute path outside the directory, and a symlink that points outside. `attachments_save` only reads from Redmine, so `read-only` mode lists it too. It writes the local file, though, so its `readOnlyHint` is `false`.

### Read files from other directories

Agents make screenshots and logs in the project they work on, not in the files directory. Two settings let `attachments_upload` read an absolute `path` there too. Both are off by default, because an upload sends a local file to Redmine, and both need `REDMINE_MCP_FILES_DIR`.

| Setting                       | Reads                                                                                                                           |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `REDMINE_MCP_READ_DIRS`       | The directories the setting names, separated by `:` (`;` on Windows). Each must exist at startup.                               |
| `REDMINE_MCP_READ_ROOTS=true` | The directories that the client shares as MCP roots. [MCP roots](../compatibility.md#mcp-roots) lists which clients share them. |

These directories are read-only. `attachments_save` still writes only to the files directory, and a relative `path` still resolves only against the files directory. The server applies the files directory's rules to an absolute path: it follows symlinks, and it refuses a path that resolves outside every allowed directory, such as `/work/app/../secret` or a symlink that points outside. A refusal lists the allowed directories. With either setting, the description of `path` says that an absolute path may name a file in a directory the server may read from.

The server reads roots over stdio only, since over `--http` the client's files are not on the server's machine. It asks a client on a 2025 protocol revision for its roots once the client initializes, and again on `notifications/roots/list_changed`. The server looks in the files directory and `REDMINE_MCP_READ_DIRS` first, and uses the roots only for an absolute path in neither, so a client that never answers `roots/list` delays no other path. The 2026-07-28 revision has no request from server to client. On it, `attachments_upload` with such a path first answers with an input-required result that asks for the roots, and the client calls again with them. The roots in that answer apply to that one call, so the next call asks again. A call with only relative paths, or with absolute paths in the files directory or `REDMINE_MCP_READ_DIRS`, asks for nothing. A call that answers other input but not the roots goes ahead without them and is not asked again, so a client that never sends roots cannot loop. A root that is not a local `file:` URL names no directory, and a root that does not exist is skipped.

### Send a file over HTTP with an upload link

Over `--http` the server has no files directory, so `attachments_upload` takes only `content_text` or `content_base64`. A screenshot then travels as base64 inside the tool call. It grows by a third, and it fills the agent's context. `attachments_upload_link` sends the bytes outside the conversation instead:

1. The agent calls `attachments_upload_link` with `files`, 1 to 20 entries of `filename` and optional `content_type` and `description`. The tool returns `{links, expires_at, max_bytes}`, one `{filename, url}` per entry.
2. The agent sends each file with its shell, such as `curl -sS --data-binary @shot.png '<url>'`.
3. The server streams the body to Redmine's `uploads.json` as the user who asked for the link. It answers `{token, filename, content_type, description}`, the reference `attachments_upload` returns.
4. The agent passes the references in `uploads` of the create or update tool, as with `attachments_upload`.

A link works for one request and expires after 5 minutes. It takes at most 5 MiB, Redmine's default attachment limit. The server counts the bytes while they stream and stops at the limit, so Redmine never gets all of a larger body. A refused upload answers `{error}`, and the agent asks for a new link. Redmine keeps an upload that nothing attaches until an admin prunes it, as with `attachments_upload`.

The server lists the tool only over HTTP with an https `REDMINE_MCP_PUBLIC_URL`, or with an http one on localhost. A link carries a sign-in's worth of upload rights, so it must not cross the network in clear text. `read-only` mode does not list it, and `no-delete` does. The client needs a shell to run curl. [Upload links](../compatibility.md#upload-links) lists which clients have one. [Upload links](http-server.md#upload-links) in the HTTP reference lists the answers and settings, and [Upload links](security.md#upload-links) explains the threat model.

### Name the text format

`REDMINE_MCP_TEXT_FORMATTING`, or `textFormatting` when you [embed the server](embedding.md), declares Redmine's Text formatting setting, which an admin sets under Administration, Settings, General. It takes Redmine's own names for the three choices that Redmine 6.1 and 7.0 offer:

| Value         | Redmine's choice                      | What the agent reads                                                                                        |
| ------------- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `common_mark` | CommonMark Markdown (GitHub Flavored) | The instructions say to write text in CommonMark. `attachments_upload` names `![](shot.png)` alone.         |
| `textile`     | Textile                               | The instructions say to write text in Textile, not Markdown. `attachments_upload` names `!shot.png!` alone. |
| `none`        | none                                  | The instructions say to write plain text. `attachments_upload` says that no syntax shows an image in notes. |

With a value set, the server drops the advice to copy the syntax of the issue's text. Without it, the instructions name no format, and `attachments_upload` offers both syntaxes as above. Redmine applies the setting to the whole server, so one value covers every project.

## Read an issue as a resource

The server offers the resource template `redmine://issues/{id}`, and the templates for one whole text that [Resource templates](tools.md#resource-templates) lists. A read of `redmine://issues/123` returns issue 123 as Markdown, built from the same data as `issue_context`. The first line holds the warning about user-written text, and the user-written text comes quoted. The resource holds the newest 20 journals, and the [result budget](tools.md#result-size) does not cap its size. The resource cuts every description and note longer than its overview in every read, as [Get text that was cut](#get-text-that-was-cut) describes. Its overviews take an eighth of the result budget, as in `issue_context`. So `REDMINE_MCP_MAX_RESULT_BYTES` sets their size here too. A line after the quoted cut text, outside the quote, names the call for the rest, such as `[shown 3998 of 9107 characters; the rest: text_read {"uri":"redmine://issues/7/journals/41/notes","offset":3998}]`. A cut diff ends with a line that names the journal, such as `[part of this diff; all of it: text_read {"uri":"redmine://issues/7/journals/41"}]`. A text that passes its overview by no more than about 150 bytes, as the [result budget](tools.md#result-size) counts them, comes whole, as it does in `issue_context`. The resource lists every attachment, newest first, each with its filename, id, size, content type, who uploaded it and when, and its description. With the plugins setting naming `checklists`, it adds a Checklist section. An unknown URI or a missing issue returns an MCP error.
