# @redmine-ts/toolkit

## 0.25.2

### Patch Changes

- d643136: The tools now follow the Redmine OpenAPI spec tags `6.1.7-r3` and `7.0.4-r5`. No tool is added or removed, and no input or output schema changes in type, enum, or requiredness. Descriptions follow the new specs:

  - `projects_archive` says that it archives the project's descendants too. `projects_unarchive` says that it also unarchives the archived ancestors, and that they come back closed when the project has a closed ancestor. `projects_close` and `projects_reopen` get a description, which says that they change the descendants too and need the Close / reopen the project permission.
  - `issues_add_watcher` and `watchers_add` say that Redmine skips inactive users and users who cannot view the resource.
  - `users_list` says that `name` reads an operator prefix such as `~` or `!` as part of the search text, and that `group_id` replaces any `is_member_of_group` filter.
  - In the filter table of `where`, the role filters say that they match the role in the record's project, and `project.status` says that Redmine ignores it next to one `project_id` without subprojects. The nine relation filters of `issues_list`, such as `blocked`, drop the word "relation", so the input schema of `issues_list` stays under 5,000 bytes, the limit of Codex.
  - `activity_id` in the filter table of `time_entries_list` says that a system-wide activity also matches its project-specific overrides.
  - `uploads` on `issues_create`, `issues_update`, `news_create`, `news_update`, and `wiki_update` asks for each token once per request, and says which entries Redmine skips. `wiki_get` and `wiki_get_start_page` say to send `version` again after a redirect.
  - The `include` of `projects_list`, `projects_create`, and `projects_get` says that an included association with no entries comes back as an empty array. The `journals` of an issue in the output of `issues_get` and `issues_create` says that an update with field changes and a private note records two journals.

  The tool listing grows by 2,703 bytes in `full` mode with every tool listed.

- Updated dependencies [d643136]
  - @redmine-ts/sdk@0.19.2

## 0.25.1

### Patch Changes

- dea4cd2: A list tool now returns an error for a `where` value with a line feed, and the error names the filter. When a line of such a value starts with an operator, Redmine reads that line alone, so the tool used to return rows for that one line. A tool also returns an error for a path parameter with a line feed, such as `project_id: "1\nfoo"`, which Redmine read as project 1.
- a2bb85d: `text_edit` now reads every carriage return as a line break, as Redmine reads it. A CRLF is one line break. A carriage return alone, or before a CRLF, is one line break of its own. An `old` with LF matches at each of these line breaks. A text without CRLF is written back with LF in place of each lone carriage return.
- Updated dependencies [dea4cd2]
  - @redmine-ts/sdk@0.19.1

## 0.25.0

### Minor Changes

- c37f451: `isApiPath` is no longer exported. Import it from `@redmine-ts/sdk` instead. It works the same.
- 110c2fd: `readText(uri)` now also reads `redmine://issues/{id}`, and returns the issue's Markdown with `mimeType` `text/markdown`. `readIssue` is gone: call `readText("redmine://issues/<id>")` and take `text`. `TEXT_TEMPLATES` now lists the issue template first, so it holds every template the MCP server lists. `DEFAULT_JOURNALS` is no longer exported. `issue_context` and the issue resource still include the newest 20 journals.

  The MCP server answers a read of a missing issue with `redmine://issues/<id> does not exist or this API key cannot see it`, as it does for the other templates. It used to say `Issue <id> does not exist or this API key cannot see it`. Its `resources/templates/list` and the text of its successful reads are unchanged.

- 7682900: `noneListed` returns `{kind: "upload_links", tool}` when the tools select only `attachments_upload_link` and no upload links are set, where it returned the `access` reason. `noneListedText` words it as `no tool that is listed without the uploadLinks option, which attachments_upload_link needs`. The server's startup message for that selection now says to set `REDMINE_MCP_PUBLIC_URL` to an https URL, or an http URL on localhost, and over stdio it says to serve over `--http`. `createRedmineMcpHandler` throws a `TypeError` that says to set `publicUrl`.

### Patch Changes

- Updated dependencies [c37f451]
  - @redmine-ts/sdk@0.19.0

## 0.24.0

### Minor Changes

- 6be0c7e: A tool definition no longer carries `_meta`. Read `alwaysLoad` instead of `_meta["anthropic/alwaysLoad"]`: it is `true` on `issue_context` and `reference_data`, the tools a client should load upfront. Read `maxResultChars` instead of `_meta["anthropic/maxResultSizeChars"]`: on the tools that the result budget cuts, it holds the budget plus 1,000 characters at any budget, where `_meta` held it only above 50,000. `@redmine-ts/mcp` maps both fields to the old `_meta` keys, so its `tools/list` is unchanged.

## 0.23.0

### Minor Changes

- e6bff11: `issues_update`, `issues_apply_update`, `issues_transition`, and `text_edit` on a description take `seen_journal_id`, the id of the newest journal the caller read, or `0` for none. With it, a write over journals the caller has not seen is refused, and nothing is written. The error result has the kind `unseen_journals`, with `reason`, `issue_id`, `seen_journal_id`, `newest_journal_id`, and the new journals as `issue_context` lists them, the key's own marked `own: true`, within the result budget. After a write with it, the result adds `seen_journal_id`, the newest journal id after the write, and `unseen_after_write`, the journals added since the check. `text_edit` refuses the field for a journal's notes or a wiki page with `invalid_input`. Without the field, the tools behave as before. `applyIssueUpdate` from `@redmine-ts/toolkit/workflows` takes `seen_journal_id` too, rejects with the SDK's `conflict` with `reason` when the check refuses, and adds `journals_after_write`, `{ newest_journal_id, unseen }`, to a `written` result.

## 0.22.0

### Minor Changes

- 44b80d2: `@redmine-ts/toolkit/workflows` exports `applyIssueUpdate(rm, lookups, update)`. It updates an issue given by names: it resolves the names as `resolveIssueUpdate` does, sends one update when every name resolves and something changes, and reads the issue back. The typed result says whether the update was refused, unchanged or written, and after a write lists the changes Redmine applied, the ones it left out, the journal that holds the notes, and whether a read after the write failed. The entry also exports its types, `AppliedIssueUpdate`, `IssueUpdateToApply`, `NotApplied` and `AddedJournal` among them.

### Patch Changes

- 0aa958d: `call` refuses a tool whose tier the access mode does not allow before the tool runs, with the `access_denied` error the SDK throws. What a caller now sees:

  - `text_edit` in `read-only` reads nothing before it answers `access_denied`. It used to read the text first, and could answer `text_changed` instead.
  - A refused `issues_transition` names `op` `transitionIssue` whether `status` is an id or a name. With an id, it used to name `updateIssue`. The refusal of `issues_apply_update` still names `updateIssue`, and the generated tools still name their operation. The other workflow tools name no `op`.
  - `checklists_update` with `delete` in `no-delete` reads the checklist, and the SDK refuses the write. `deletes` now says that `` `_destroy` in `checklists_attributes` deletes that record ``, where it said `delete removes checklist items`. An id that the checklist lacks now answers `unknown_item` before that refusal.

- Updated dependencies [0aa958d]
- Updated dependencies [2f24036]
  - @redmine-ts/sdk@0.18.0

## 0.21.0

### Minor Changes

- c5db94f: `createRedmineTools` now sets `idempotentHint` from the SDK catalog's `safety` instead of the HTTP method. A caller that retries the tools marked idempotent no longer retries an update, so it no longer adds a journal twice.

  - A tool whose operation is `write` has `idempotentHint: false`. That covers every `POST`, `PUT` and `PATCH` tool, such as `issues_update`.
  - `issues_apply_update`, `issues_transition` and `text_edit` have `idempotentHint: false`.

- 59a8188: `hidingKeys(fetch, redact)` now reads every response body as text, a successful download included. It used to pass a response through unread when the request carried `Accept: */*`, which the SDK sends for a download. A client that downloads files through `hidingKeys` now gets changed bytes. Such a client needs `hidingKeys(fetch, redact, { errorsOnly: true })`. With that option, `hidingKeys` passes each successful response through unread and still hides keys in the others.

  The tools now download every file through a client with `errorsOnly`. `attachments_download`, `attachments_save`, `text_read` and `readText` of `redmine://attachments/{id}` get a file's bytes whatever `Accept` header the SDK sends. `attachments_download` and `readText` still hide the credential in the text of a text file. A failed download still has its keys hidden.

  `text_edit` now returns an error result of kind `invalid_input` when hiding one of its credentials forms another in the text. It used to reject the promise of `call` with a plain `Error`. It writes nothing in either case.

- 4be0823: The tool texts name only the options of `createRedmineTools`. They no longer name the environment variables, flags, or OAuth sign-in of `@redmine-ts/mcp`, and they no longer say "this server".

  - `call` refuses a plugin tool with `checklists_update needs the checklists plugin, which the plugins option leaves out. Nothing was sent.`
  - `call` refuses a tool that `tools` leaves out, and the text names the `tools` option.
  - A 401 says `Redmine rejected the credentials (401). Check the API key or token in auth.`
  - A redirect to another Redmine address says to use that address as `baseUrl`.
  - A version refusal says that `version` is set to the declared version.
  - The description of `raw_request` and of its `path` say that the path is relative to the base URL.
  - The descriptions of `attachments_upload` and `attachments_save` name the files directory, not the server's.
  - `forLog` writes `forLog could not copy this error for the log` for an error it cannot copy.

  `noneListed` returns a `NoneListed` object instead of a string. The object is `{kind: "plugin", plugin, tool}`, `{kind: "files_dir", tool}`, or `{kind: "access", access, version}`. Your program words it with its own settings. The new `noneListedText(reason)` words it in English with the options of `createRedmineTools`. The main entry exports both `noneListedText` and the type `NoneListed`.

  The JSON of a `raw_request` 401 on a path outside Redmine's API has the new field `outside_api: true`.

### Patch Changes

- f2ebd51: The upload tools refuse the same entries as before, still before they send anything, and the checks now come from the SDK's `checkUploads`. The refusals of a missing token and of a token Redmine cannot read no longer name `attachments_upload`. They say what an upload returns.
- Updated dependencies [c608f11]
- Updated dependencies [f2ebd51]
  - @redmine-ts/sdk@0.17.0

## 0.20.0

### Minor Changes

- 361971a: Four more tools report the files their uploads attached, as `issues_create` and `issues_update` do.

  - `news_update` with `uploads` returns `attachments`, in the order of `uploads`, and `not_attached`, the indexes of the uploads Redmine dropped. It reads the news once after the write.
  - `news_create` with `uploads` returns the same fields. Redmine answers it with no id. So the tool lists the project's newest news before the write. After the write, it lists the news again and reads each newer news with the same title.
  - `wiki_update` with `uploads` returns the same fields. It adds `attachments` to `include`. For a new page, it reads the files from Redmine's 201 response. For a page that exists, it reads the page once after the 204, at the page a redirected title points at.
  - `files_create` returns its file in `attachments`. It reads the file once after the write.
  - When a read after a saved write fails, the result has `attachments_unread` in place of the files, and the call still succeeds.
  - The four tools refuse an upload before they send anything when it has no token, a malformed token, the same id as another token, or a description over 255 characters.
  - `wiki_update` with `include: ["attachments"]` lists a new page's files in the short form of `issue_context`.

### Patch Changes

- bc99f69: A `GET` of one record, such as `issues.get`, now rejects when Redmine answers 2xx with an empty body or without an object under the root key. It used to resolve to `undefined`. The call throws a `RedmineError` of kind `protocol` with `data.reason` `"missing_record"`. `data.status` holds the status, and `data.body` holds up to 2 KiB of the response. Code that switches on `data.reason` gets this new value.

  A write that answers this way still resolves, because Redmine made the change.

  With `as`, a `users/current.json` answer without `user` now fails with `missing_record` in place of `switch_user_rejected`. The client sends nothing as the other user in either case.

  `issue_context`, `text_read`, `text_edit` and `issues_apply_update` now return a tool error that names the status and the body, where they threw a `TypeError` before. API keys in that body are hidden, as in every other result. When the read after a write gets such an answer, the write still succeeds.

- Updated dependencies [bc99f69]
  - @redmine-ts/sdk@0.16.0

## 0.19.0

### Minor Changes

- 569b647: The new `text_edit` tool changes part of a description, a journal's notes or a wiki page by old and new text. An agent sends only the part that changes. `text_edit` takes the `hash` of the text the agent read, and refuses with `text_changed` when the text changed since. Each edit's `old` must occur exactly `count` times, 1 by default. Otherwise `text_edit` refuses with `edit_not_found`, `edit_ambiguous` or `edit_count_mismatch`, and writes nothing. For a wiki page, `text_edit` sends `version`, so Redmine refuses a stale write itself. For a description, `text_edit` reports a save it replaced as `overwrote`. `text_edit` matches the edits against the text as tool results show it, with a placeholder for the server's credential. It refuses an edit that would match into the credential or change it, and writes the credential back unchanged. `read-only` does not list it.
- 76b8ad4: `issues_get`, `issue_context` and the wiki page tools now put `<field>_hash` beside a text that comes whole: `description_hash`, `notes_hash` or `text_hash`. It holds the `hash` the text's `<field>_range` would carry. A cut text keeps only its range. An empty text gets no hash. The result budget counts the hashes, so `issues_get` with journals can keep fewer journals than before, and `issue_context` cuts a text when its overview and range take fewer bytes than the whole text and its hash.

### Patch Changes

- Updated dependencies [b01e1af]
  - @redmine-ts/sdk@0.15.0

## 0.18.0

### Minor Changes

- b714d3c: The message for `moved` without `page` no longer says that the tool follows no redirects. It ends with the SDK's `hint` instead, and, when the error has `base_url`, with that address as the Redmine URL to use. When Redmine's redirect has no `location`, the message says only that Redmine answered a redirect. A browser's opaque redirect now gives `moved` after one request, where it gave `network` after three.

### Patch Changes

- Updated dependencies [10e8420]
  - @redmine-ts/sdk@0.14.0

## 0.17.0

### Minor Changes

- 81dd10c: `text_read` takes `from_end: true`. It returns the last part of a text that fits the result budget, from a line start. So one call shows the error at the end of a log or build output. `text_read` refuses a call with both `from_end` and `offset`.
- f4bedf3: `issues_create` with `uploads` returns `attachments`, the files it attached, in the order of `uploads`. It returns `not_attached`, the indexes of the uploads Redmine dropped for their new `filename`. The tool adds `attachments` to `include` and reads both from Redmine's 201 response, so the create stays one request. With `include: ["attachments"]`, `attachments` lists every file of the new issue in the short form of `issue_context`, without `content_url`, `author` and `created_on`. With `uploads` too, the uploaded files come first and the other files follow. Without that `include`, `attachments` lists only the uploaded files.

  `issues_create` and `issues_update` refuse two upload tokens with the same attachment id, such as `144.9f86` and `0144.9f86`, before they send anything. `issues_create` also refuses what `issues_update` refuses: an entry without a token, a token not in the form `<id>.<hex digest>`, and a description over 255 characters.

- 0fd3dc5: The overview of a long description or note in `issue_context` and `readIssue` takes an eighth of `maxResultBytes`, in place of 4000 characters. The toolkit counts it in bytes of compact JSON, as it counts the result budget. The overview takes 4,000 bytes at the default budget and 125 bytes at the smallest. `next_offset` still counts UTF-16 code units.

### Patch Changes

- 6a45797: `createRedmineTools` now hides the credential in the `url` that the `observe` option gets. A caller can write the credential into a path or a query, such as through `raw_request`. Redmine still gets the URL as the caller wrote it. With `dangerouslyRevealApiKeys`, `observe` gets the URL unchanged. `createRedmineTools` also hides each token of 20 characters or more that a `BearerSource` in `auth.bearer` returns. It keeps hiding the 16 newest tokens, so an earlier token stays hidden after a refresh. Tools built for another source do not hide that token.

## 0.16.1

### Patch Changes

- bdcf6fe: `issue_context` now cuts a long description when the result goes over the budget even with the description cut. Before, it returned the whole description, which made the result larger.
- c6d8bb8: When a tool or the `redmine://attachments/{id}` resource refuses a file over a limit, it rounds the file's size up and the limit down. The size then always reads above the limit. Descriptions round a limit down, so they never state more than a tool accepts. The `attachments_upload_link` description states an `uploadLinks.maxBytes` under 1 KiB in bytes.

## 0.16.0

### Minor Changes

- c3f4f0e: `attachments_download` returns a text attachment up to 5 MiB, up from 100 KiB, and holds to the result budget. A text that fits comes whole. A longer one comes as its first range in `text`, with `text_range` `{offset, next_offset, total_length, remaining, uri, hash}` and a resource link to `redmine://attachments/{id}`, and `text_read` pages the rest. A text over 5 MiB still returns `content: "none"` and a note, and nothing is downloaded.

  - The output schema changes: `text` can hold the first range of the text, and `text_range` is new.
  - The `tools` option lists `text_read` beside `attachments_download`.
  - The server's credential is hidden in the whole text of an attachment before it is cut, so no range holds part of it. `text_read` and `readText` read it the same way.

- 95d43e2: Breaking: `attachments_upload` takes `files`, a list of 1 to 20 entries, and returns `{uploads}`, one reference per entry in order. Each entry takes the fields the tool took before. With `path`, `filename` defaults to the last segment of the path. The tool checks every entry before it sends anything. When Redmine refuses a file after it stored earlier ones, the error data has `kind: "upload_stopped"`, the stored references in `uploads`, and the failed index in `failed`, so a retry sends only the rest. An unknown key inside a list entry is now named in the error, such as `unknown argument "path"; files[0] takes ...`.
- 06ec433: `issue_context` returns long text as ranges and puts no marker in the text.

  - A description or a note over 4000 characters that does not fit comes as its first 4000 characters, with `description_range` in `issue` or `notes_range` in the journal. Its `uri` names `redmine://issues/{issue_id}/description` or `redmine://issues/{issue_id}/journals/{journal_id}/notes`, so one `text_read` from `next_offset` returns the rest. The result links each cut text as a resource.
  - `full` and `notes_offset` are gone, and a call that passes either is refused with kind `invalid_input`. Read one journal whole with `text_read` or a resource read of `redmine://issues/{issue_id}/journals/{journal_id}`, and older journals with `journals_before`.
  - A diff that leaves anything out comes with `journal_uri`, the journal as Markdown with every diff whole, in `issue_context` and in `issues_get`. The `[clipped: …]` marker is gone from descriptions, notes and diffs.
  - `readIssue` ends a cut text with a line that names the call for the rest, such as `[shown 4000 of 9107 characters; the rest: text_read {"uri":"redmine://issues/7/journals/41/notes","offset":4000}]`.

- c6c0c03: `issues_get` with `include: ["journals"]` returns a description change whose old or new text spans lines or passes 350 characters, and a custom field change whose old or new value spans lines, as `{property, name, diff}`. The diff is the one `issue_context` shows, with the same caps, in place of `old_value` and `new_value`. A diff that leaves anything out comes with `journal_uri`, the journal as Markdown with every diff whole. Other details keep Redmine's shape. Before, each edit of a long description carried the whole old and new text.
- 2d360ba: Long text in one record is cut into ranges that fit the result budget, with a resource link to the whole text after the JSON.

  - `wiki_get`, `wiki_get_version` and `wiki_get_start_page` return the first range of the page text, with `text_range`, when it passes the budget.
  - `issues_get` returns the first range of the description, with `description_range`. With journals, it cuts the notes of the journals it keeps, from the newest, and returns `notes_range`.
  - `text_read` pages the rest of a range from `issues_get` or a wiki page tool: pass its `uri`, `next_offset` as `offset`, and `hash`. Those tools take no offset of their own.
  - The `tools` option lists `text_read` whenever the tools it keeps include one that returns ranges: `issues_get`, `issue_context` or a wiki page tool. `tools: ["issues_get"]` lists `issues_get` and `text_read`.
  - `issue_context` returns a long description or long notes as their first range, with `description_range` or `notes_range`, as the next changeset describes.
  - Each range field holds `{offset, next_offset, total_length, remaining, uri, hash}`. `remaining` counts the characters after the range and is 0 at the end. `uri` names the resource that holds the whole text, with the version for a wiki page. `hash` is the first 12 hex characters of the SHA-256 of the whole text, the same for every range of it.
  - A range ends at a line break in its second half when there is one, unless it reaches the end of the text, and never inside a character.
  - `readText(uri)` returns `{ text, mimeType }`: the whole text behind a link and its template's MIME type, or `undefined` for a URI that no template matches. `TEXT_TEMPLATES` lists the URI templates it reads. `ContentBlock` now includes `ResourceLink`.

- d09ec26: `raw_request` returns a response over the result budget as a range of its compact JSON and pages a `GET` response with the new `response_offset` and `response_hash` inputs.

  - The result over the budget is `{status, response_text, response_range, message}`. `response_range` holds `{offset, next_offset, total_length, remaining, uri, hash}`, cut as the other range fields are, and its `uri` is always `null`. For the next range, send the same `GET` again with `response_offset` set to `next_offset` and `response_hash` set to `hash`. The server sends the `GET` again on every call.
  - With `response_hash`, a response that changed since is refused with kind `text_changed`.
  - `response_offset` or `response_hash` on a `POST`, `PUT`, `PATCH` or `DELETE` is refused with kind `invalid_input` before anything is sent. A write response over the budget still comes cut, and its message says that the rest cannot be read again.
  - Breaking: the result no longer carries `truncated` or `bytes`. `response_range.remaining` above 0 says that the response was cut, and `total_length` counts UTF-16 code units, not bytes.

- 2431ff4: `localFiles(dir, { readDirs, moreReadDirs })` names more directories that `attachments_upload` reads by absolute path and never writes. `moreReadDirs` is called only for an absolute path outside the files directory and `readDirs`, so its list may change. The path rules of the files directory apply there too: symlinks are followed, and a path that resolves outside every allowed directory is refused with a message that lists them. `LocalFiles` gains an optional `readDirs`, and the description of `path` mentions the extra directories when it is set.
- 2f96ddc: The new `text_read` tool in the `workflow` group pages a cut text by the `uri` of its range and an `offset`, held to the result budget. With `hash`, it refuses with kind `text_changed` when the text changed since.

  - Two new text templates: `redmine://issues/{issue_id}/journals/{journal_id}` returns one journal as Markdown with its notes and every change in full, and `redmine://attachments/{id}` returns a text attachment's content up to 5 MiB, refusing a larger one with kind `invalid_input` before it downloads anything. `text_read` and `readText` read both.

- b65877e: `plugins: ["checklists"]` adds typed support for the RedmineUP Checklists plugin: the `checklists_update` tool, in its own `checklists` group, and `checklist` and `checklist_unavailable` in the first page of `issue_context` and in `readIssue`. `checklists_update` adds, renames, ticks, moves and deletes items in one call, refuses `delete` in `no-delete` before any request, and reports changes the plugin drops. Without `plugins`, the tools list nothing new and send no checklist request. `PLUGINS` and `checkPlugins` are exported, and `noneListed` reads `plugins` from its settings argument.
- 406e2a9: `createRedmineTools` takes `uploadLinks`, an object with `maxBytes` and `create(files)`, which returns one link for each file in order, and then lists `attachments_upload_link`. The tool takes `files: [{filename, content_type, description}]` and returns `{links, expires_at, max_bytes}`. The description of `attachments_upload` points to it when it is listed. The `UploadLinks`, `UploadLinkFile`, and `WorkflowSettings` types are exported. `noneListed` takes `WorkflowSettings`, `{dir, textFormatting, readsMore, uploadLinks}`, as its fourth argument in place of `dir`, so `uploadLinks: {maxBytes}` lists the link tool as `createRedmineTools` does.

### Patch Changes

- Updated dependencies [484593d]
  - @redmine-ts/sdk@0.13.0

## 0.15.0

### Minor Changes

- 124629f: The new `issues_apply_update` tool writes an issue update given by names. It takes the input of `issues_propose_update` and resolves every name the same way. The `no-delete` and `full` modes list it.

  - When any name is refused, it writes nothing and returns an error result that lists every refused name with its candidates or allowed values.
  - Otherwise it sends one update with the resolved ids, `subject` and `notes`, and returns the diff, the picks, and the journal that holds the notes.
  - After the write, it reads the issue back. A change Redmine saved without applying, such as a status the workflow dropped, moves from `diff` to `not_applied`, and `message` names it. Notes that no new journal of the key's user holds, as when the key's role may not add notes, go to `not_applied` too.
  - `ok` is `false` when Redmine answered success but applied none of the update.
  - Notes that are only whitespace are not sent.
  - A 422 from Redmine comes back with Redmine's messages, as for the other write tools.

- a91f331: The new `issues_propose_update` tool takes an issue update by names and writes nothing. It returns the diff, the person picked for each user field, the refusals, and the ids that `issues_update` takes. Every access mode lists it.

  - The status, tracker, priority, target version, category, and custom field values match by name. An exact name is taken, and so is the only partial match. Several matches are refused with every candidate. A name with no match is refused with the valid names.
  - People match among the project's members, and locked users are skipped. An exact full name or login is taken when it names one member. Several matches are refused with each candidate's id, name, and login. The assignee and user custom fields also take a user id.
  - `"me"` is the key's user. It is refused when that user is not a member. In a project of more than 500 members, it is taken with `more_members: true`, and Redmine checks the membership on the write.
  - A key without admin rights reads logins only in projects of up to 25 members. An admin key reads up to 500 users that match. When the logins could not all be read, a one-word name is refused with kind `login_unchecked`, because it may be another member's login. The refusal lists the members whose name matches, with their ids. A candidate whose own login is the name is taken.
  - A status outside the issue's workflow is refused with the allowed statuses.
  - Two names for the same custom field are refused.
  - With an admin key, custom field values match against the field definitions. With another key, field names come from the issue and values pass as given. `custom_fields_from` says which ran.

  The new `@redmine-ts/toolkit/workflows` entry exports `resolveIssueUpdate` and `createLookups`, with no zod. The entry is experimental.

## 0.14.0

### Minor Changes

- eb96246: `issue_context` and `reference_data` carry `"anthropic/alwaysLoad": true` in `_meta`, so Claude Code loads their schemas upfront instead of behind its tool search. Breaking: those two tools now always carry `_meta`, so a present `_meta` no longer means a result budget is set. The `_meta` type of `RedmineTool` now has both keys optional, and code that reads `"anthropic/maxResultSizeChars"` must handle `undefined`.

### Patch Changes

- 52e0c02: The toolkit now shares its version with `@redmine-ts/mcp`, so this release skips from 0.2.0 to the MCP server's version.

## 0.2.0

### Minor Changes

- b4df862: The `textFormatting` option of `createRedmineTools` declares Redmine's Text formatting setting: `common_mark`, `textile`, or `none`. `instructions` then tell the model which syntax to write, and the description of `attachments_upload` shows images in that syntax alone. Another value throws a `TypeError`. Without the option, the tools stay the same. The main entry exports `TEXT_FORMATTINGS`, `checkTextFormatting`, and the `TextFormatting` type.

### Patch Changes

- 73ec0cf: A tools selection that lists nothing because `attachments_save` has no files directory now says so. Before, the error blamed the access mode. Over stdio the error names `REDMINE_MCP_FILES_DIR`. Over HTTP it says that the server serves no local files.
- 94ff9ec: Each sentence of the server instructions now reads correctly when the server leaves out the tool that a neighbouring sentence names. In `read-only` access the instructions said "attachments_download carries one back" after leaving out `attachments_upload`. They now say "attachments_download carries a file from Redmine." The sentence on heavy list fields no longer reads "other lists" when `issues_list` is not listed. The paragraph on paging appears only when the server lists a list tool.
- 0292b76: Hidden credentials now read `[hidden by @redmine-ts/toolkit]` instead of `[hidden by @redmine-ts/mcp]`, because the toolkit hides them.

## 0.1.0

### Minor Changes

- 6be4825: First release. `createRedmineTools` returns the Redmine tools of `@redmine-ts/mcp` for a program that registers tools itself: each tool's definition with its `tier` and its read-only JSON Schemas, the instructions for the model, a `call` function that returns the same result as the MCP server's `tools/call`, and `readIssue`, which returns the Markdown of the `redmine://issues/{id}` resource. The package imports nothing from the MCP SDK. After `signal` aborts, `call(name, args, { signal })` stops the tool's requests to Redmine and rejects once the step in progress settles. `call` throws `UnknownToolError` for a name that is not a tool. The package also exports the types its functions name, such as `Annotations`, the result budget limits, `DEFAULT_JOURNALS`, `MAX_UPLOAD_BYTES`, `allows` and `isApiPath`, the tool groups of the `tools` option with `TOOL_GROUPS`, `selectTools`, `selectedTools` and `noneListed`, the credential hiding of `redactor`, `hidingKeys` and `forLog`, and `localFiles` from `@redmine-ts/toolkit/node`.

### Patch Changes

- Updated dependencies [6f96959]
- Updated dependencies [f2c0959]
  - @redmine-ts/sdk@0.12.0
