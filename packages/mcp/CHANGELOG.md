# @redmine-ts/mcp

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
- Updated dependencies [d643136]
  - @redmine-ts/sdk@0.19.2
  - @redmine-ts/toolkit@0.25.2

## 0.25.1

### Patch Changes

- dea4cd2: A list tool now returns an error for a `where` value with a line feed, and the error names the filter. When a line of such a value starts with an operator, Redmine reads that line alone, so the tool used to return rows for that one line. A tool also returns an error for a path parameter with a line feed, such as `project_id: "1\nfoo"`, which Redmine read as project 1.
- 1c193cc: The OAuth server now refuses a token, code or state that differs from the one it issued only in the unused bits of its last character. It used to read such a value as the one it issued. A client that sends back each value as it got it sees no change.
- Updated dependencies [dea4cd2]
- Updated dependencies [dea4cd2]
- Updated dependencies [a2bb85d]
  - @redmine-ts/toolkit@0.25.1
  - @redmine-ts/sdk@0.19.1

## 0.25.0

### Minor Changes

- 110c2fd: `readText(uri)` now also reads `redmine://issues/{id}`, and returns the issue's Markdown with `mimeType` `text/markdown`. `readIssue` is gone: call `readText("redmine://issues/<id>")` and take `text`. `TEXT_TEMPLATES` now lists the issue template first, so it holds every template the MCP server lists. `DEFAULT_JOURNALS` is no longer exported. `issue_context` and the issue resource still include the newest 20 journals.

  The MCP server answers a read of a missing issue with `redmine://issues/<id> does not exist or this API key cannot see it`, as it does for the other templates. It used to say `Issue <id> does not exist or this API key cannot see it`. Its `resources/templates/list` and the text of its successful reads are unchanged.

- 7682900: `noneListed` returns `{kind: "upload_links", tool}` when the tools select only `attachments_upload_link` and no upload links are set, where it returned the `access` reason. `noneListedText` words it as `no tool that is listed without the uploadLinks option, which attachments_upload_link needs`. The server's startup message for that selection now says to set `REDMINE_MCP_PUBLIC_URL` to an https URL, or an http URL on localhost, and over stdio it says to serve over `--http`. `createRedmineMcpHandler` throws a `TypeError` that says to set `publicUrl`.

### Patch Changes

- Updated dependencies [c37f451]
- Updated dependencies [c37f451]
- Updated dependencies [110c2fd]
- Updated dependencies [7682900]
  - @redmine-ts/sdk@0.19.0
  - @redmine-ts/toolkit@0.25.0

## 0.24.0

### Patch Changes

- Updated dependencies [6be0c7e]
  - @redmine-ts/toolkit@0.24.0

## 0.23.0

### Minor Changes

- e6bff11: `issues_update`, `issues_apply_update`, `issues_transition`, and `text_edit` list a `seen_journal_id` input, the id of the newest journal the caller read. With it, a write over journals the caller has not read is refused with the kind `unseen_journals`, and the refusal lists the new journals with names, the key's own marked `own: true`. A write with it adds `seen_journal_id`, the newest journal id after the write, and `unseen_after_write`, the ids of journals added since the check.

### Patch Changes

- Updated dependencies [e6bff11]
  - @redmine-ts/toolkit@0.23.0

## 0.22.0

### Patch Changes

- 0aa958d: The server takes the order of the access modes from `@redmine-ts/sdk`, and the toolkit refuses a tool that the mode hides before it runs. Over OAuth, a write tool that the token's scope does not allow now gets HTTP 403 `insufficient_scope` without reading anything first. `text_edit` used to read the text and could answer an error result with HTTP 200, and `attachments_upload_link` used to hand out links. The refusal texts of the toolkit change as its changeset says.
- Updated dependencies [0aa958d]
- Updated dependencies [2f24036]
- Updated dependencies [44b80d2]
- Updated dependencies [0aa958d]
  - @redmine-ts/sdk@0.18.0
  - @redmine-ts/toolkit@0.22.0

## 0.21.0

### Minor Changes

- c5db94f: `tools/list` now marks every update tool with `idempotentHint: false`. A client that retries idempotent tools after a timeout no longer retries an update, so it no longer posts a comment twice.

  - `issues_update`, `issues_apply_update`, `issues_transition` and `text_edit` list `idempotentHint: false`. Redmine adds a journal each time one of them sends notes.
  - Every other tool that sends `PUT` or `PATCH` lists `idempotentHint: false` too, such as `projects_update`, `wiki_update`, `time_entries_update`, `journals_update` and `attachments_update`.
  - Reads and deletes still list `idempotentHint: true`. `readOnlyHint` and `destructiveHint` do not change.

- 4be0823: The tool descriptions no longer name `REDMINE_URL` or "this server". The description of `raw_request` says that `path` is relative to the base URL. A client that caches `tools/list` sees the new texts once its cache expires.

  An error result now has the toolkit's sentence first, and then the server adds a sentence that names its own setting:

  | Kind                       | The server adds                                                                                                                                        |
  | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
  | `plugin_off`               | `redmine-mcp reads that option from REDMINE_MCP_PLUGINS or --plugins.`                                                                                 |
  | `not_listed`               | `redmine-mcp reads that option from REDMINE_MCP_TOOLS or --tools.`                                                                                     |
  | `unauthorized`             | `For this server, check REDMINE_API_KEY, or the X-Redmine-API-Key header over HTTP; over OAuth, the sign-in was revoked in Redmine, so sign in again.` |
  | `unsupported_version`      | `redmine-mcp reads version from REDMINE_VERSION.`                                                                                                      |
  | `moved`, with a `base_url` | `redmine-mcp reads baseUrl from REDMINE_URL.`                                                                                                          |

  A `raw_request` 401 on a path outside Redmine's API gets no added sentence. Its JSON has the new field `outside_api: true`.

  A tools setting that selects only plugin tools stops the server at startup with a new text, such as `REDMINE_MCP_TOOLS selects no tool that is listed without the checklists plugin, which checklists_update needs. Add it to REDMINE_MCP_PLUGINS or --plugins.` The text no longer ends in `Set one with REDMINE_MCP_FILES_DIR.` when the selection also holds `attachments_save`. `createRedmineMcpHandler` ends the same error with `Add it to the plugins option.`

  The main entry no longer exports `RedmineMcpOptions` or `Observation`. Import `RedmineToolsOptions` and `Observation` from `@redmine-ts/toolkit`. `createRedmineMcpServer` takes `RedmineToolsOptions`.

### Patch Changes

- 59a8188: `text_edit` now returns an error result of kind `invalid_input` when hiding one of the server's credentials forms another in the text. Two tokens of one bearer source can do that. It writes nothing. The request used to fail with a JSON-RPC error and no tool result.
- f2ebd51: The upload tools refuse the same entries as before, still before they send anything, and the checks now come from the SDK's `checkUploads`. The refusals of a missing token and of a token Redmine cannot read no longer name `attachments_upload`. They say what an upload returns.
- Updated dependencies [c5db94f]
- Updated dependencies [59a8188]
- Updated dependencies [c608f11]
- Updated dependencies [f2ebd51]
- Updated dependencies [4be0823]
- Updated dependencies [f2ebd51]
  - @redmine-ts/toolkit@0.21.0
  - @redmine-ts/sdk@0.17.0

## 0.20.0

### Minor Changes

- 361971a: Four more tools tell the agent which uploaded files they attached, with the ids that `attachments_download` takes, so the agent need not read the record again.

  - `news_create`, `news_update` and `wiki_update` with `uploads` return `attachments` and `not_attached`, as `issues_update` does.
  - `files_create` returns its file in `attachments`.
  - When the read after a saved write fails, the result has `attachments_unread`, and the call still succeeds.
  - The four tools refuse an upload that `issues_update` refuses before they send anything.

### Patch Changes

- bc99f69: A `GET` of one record, such as `issues.get`, now rejects when Redmine answers 2xx with an empty body or without an object under the root key. It used to resolve to `undefined`. The call throws a `RedmineError` of kind `protocol` with `data.reason` `"missing_record"`. `data.status` holds the status, and `data.body` holds up to 2 KiB of the response. Code that switches on `data.reason` gets this new value.

  A write that answers this way still resolves, because Redmine made the change.

  With `as`, a `users/current.json` answer without `user` now fails with `missing_record` in place of `switch_user_rejected`. The client sends nothing as the other user in either case.

  `issue_context`, `text_read`, `text_edit` and `issues_apply_update` now return a tool error that names the status and the body, where they threw a `TypeError` before. API keys in that body are hidden, as in every other result. When the read after a write gets such an answer, the write still succeeds.

- Updated dependencies [361971a]
- Updated dependencies [bc99f69]
  - @redmine-ts/toolkit@0.20.0
  - @redmine-ts/sdk@0.16.0

## 0.19.0

### Minor Changes

- 569b647: The new `text_edit` tool changes part of a description, a journal's notes or a wiki page by old and new text. An agent sends only the part that changes. `text_edit` takes the `hash` of the text the agent read, and refuses with `text_changed` when the text changed since. Each edit's `old` must occur exactly `count` times, 1 by default. Otherwise `text_edit` refuses with `edit_not_found`, `edit_ambiguous` or `edit_count_mismatch`, and writes nothing. For a wiki page, `text_edit` sends `version`, so Redmine refuses a stale write itself. For a description, `text_edit` reports a save it replaced as `overwrote`. `text_edit` matches the edits against the text as tool results show it, with a placeholder for the server's credential. It refuses an edit that would match into the credential or change it, and writes the credential back unchanged. `read-only` does not list it.
- 76b8ad4: `issues_get`, `issue_context` and the wiki page tools now put `<field>_hash` beside a text that comes whole: `description_hash`, `notes_hash` or `text_hash`. It holds the `hash` the text's `<field>_range` would carry. A cut text keeps only its range. An empty text gets no hash. The result budget counts the hashes, so `issues_get` with journals can keep fewer journals than before, and `issue_context` cuts a text when its overview and range take fewer bytes than the whole text and its hash.

### Patch Changes

- Updated dependencies [b01e1af]
- Updated dependencies [569b647]
- Updated dependencies [76b8ad4]
  - @redmine-ts/sdk@0.15.0
  - @redmine-ts/toolkit@0.19.0

## 0.18.0

### Minor Changes

- 10e8420: The server no longer sends the API key to another host, and no longer sends a write again, when Redmine answers with a redirect outside `REDMINE_URL`. Before, it followed every redirect. It kept the API key on a hop to another host, `https` to `http` included, and it sent a `PUT` or `DELETE` again to the new address.

  A read now follows a redirect only within `REDMINE_URL`. A file download, such as `attachments_download`, also follows a redirect to `https` elsewhere, without the API key. Every other redirect fails with the kind `moved`, and the tool sends nothing to its `location`. The message says why the tool stopped. When the redirect names the same API path at another address, the message names that address.

  - A `REDMINE_URL` on `http` that relies on the server's upgrade to `https` now fails with `moved`. So does an alias that redirects to the canonical host. Set `REDMINE_URL` to the server's real `https` address, which the message names.
  - Over OAuth, a 401 from outside `REDMINE_URL`, such as signed storage, stays a tool error and does not end the sign-in.
  - A write that gets a redirect fails with `moved`. A `raw_request` to a plugin route that answers a write with a redirect now reports `moved` instead of `not_acceptable`.

### Patch Changes

- Updated dependencies [10e8420]
- Updated dependencies [b714d3c]
  - @redmine-ts/sdk@0.14.0
  - @redmine-ts/toolkit@0.18.0

## 0.17.0

### Minor Changes

- f4bedf3: `issues_create` now tells the agent which files it attached, with the ids that `attachments_download` takes. It also names the uploads Redmine dropped, so the agent need not read the new issue again. With `include: ["attachments"]`, its files come in the short form of `issue_context`, which has no `content_url`. `issues_create` and `issues_update` refuse an upload that names a file already in `uploads` before they write anything.
- 0fd3dc5: `issue_context` and the `redmine://issues/{id}` resource cut a long description or note to an eighth of `REDMINE_MCP_MAX_RESULT_BYTES`. They cut it at 4000 characters before. At the default budget, a note of plain letters shows 3998 characters. A Russian note shows about half as many. At a small budget, `issue_context` now keeps older journals beside a long note. The overview ends at a line break when one falls in its second half.
- 81dd10c: `text_read` takes `from_end: true`. It returns the last part of a text that fits the result budget, from a line start. So one call shows the error at the end of a log or build output. `text_read` refuses a call with both `from_end` and `offset`.

### Patch Changes

- 6a45797: A server from `createRedmineMcpServer` now hides the tokens that a `BearerSource` in `auth.bearer` returns in tool results. Before, it hid only a credential given as a string. The server also shows `[hidden by @redmine-ts/toolkit]` in place of the credential in the `url` that `observe` gets. `docs/mcp/security.md` now lists what the server hides and what it does not.
- Updated dependencies [81dd10c]
- Updated dependencies [f4bedf3]
- Updated dependencies [6a45797]
- Updated dependencies [0fd3dc5]
  - @redmine-ts/toolkit@0.17.0

## 0.16.1

### Patch Changes

- bdcf6fe: `issue_context` now cuts a long description when the result goes over the budget even with the description cut. Before, it returned the whole description, which made the result larger.
- c6d8bb8: When the server refuses a file over a limit, it states a size above that limit. A file one byte over 5 MiB read "5.0 MB, over the 5.0 MB limit" and now reads "5.1 MB, over the 5.0 MB limit". The `attachments_upload_link` description rounds `REDMINE_MCP_UPLOAD_LINK_MAX_BYTES` down, so 5,000,000 reads as 4.7 MB.
- Updated dependencies [bdcf6fe]
- Updated dependencies [c6d8bb8]
  - @redmine-ts/toolkit@0.16.1

## 0.16.0

### Minor Changes

- c3f4f0e: `attachments_download` returns a text attachment up to 5 MiB, up from 100 KiB, and holds to the result budget. A longer text comes as its first range in `text`, with `text_range`, and `text_read` pages the rest. Its output schema changes to match. `REDMINE_MCP_TOOLS`, `--tools` and the `tools` option list `text_read` beside `attachments_download`. A text over 5 MiB still returns only its metadata and a note.
- 95d43e2: Breaking: `attachments_upload` uploads 1 to 20 files in one call. It takes `files: [{filename, content_text | content_base64 | path, ...}]` and returns `{uploads}`, one reference per file in order, to pass as `uploads` of the create and update tools.
- 06ec433: `issue_context` returns a long description or long notes as their first 4000 characters with `description_range` or `notes_range`, and `text_read` from `next_offset` returns the rest. `full` and `notes_offset` are gone and refused. `text_read` of `redmine://issues/{issue_id}/journals/{journal_id}` returns one journal whole. A cut diff in `issue_context` or `issues_get` comes with `journal_uri` in place of a marker. The `redmine://issues/{id}` resource ends a cut text with a line that names the `text_read` call for the rest, in place of the `[clipped: …]` marker.
- c6c0c03: `issues_get` with `include: ["journals"]` returns a long or multi-line description change, and a multi-line custom field change, as a line diff in `diff` in place of `old_value` and `new_value`, as `issue_context` shows it. Other journal details keep Redmine's shape.
- 2d360ba: Long text in one record is cut into ranges that fit the result budget: wiki page text in the wiki page tools as `text_range`, the description and kept notes in `issues_get` and `issue_context` as `description_range` and `notes_range`. Each range holds `{offset, next_offset, total_length, remaining, uri, hash}` and comes with a `resource_link` to the whole text. Every tool returns the first range, and `text_read` pages the rest. `REDMINE_MCP_TOOLS`, `--tools` and the `tools` option list `text_read` whenever the tools they keep include `issues_get`, `issue_context` or a wiki page tool. The server lists the resource templates `redmine://projects/{project_id}/wiki/{title}{?version}`, `redmine://issues/{issue_id}/description` and `redmine://issues/{issue_id}/journals/{journal_id}/notes`, and a read returns the whole text.
- 484593d: `raw_request` on a `no-delete` server refuses `_destroy` inside a field that ends in `_attributes`, which makes Redmine delete that nested record, such as a RedmineUP Checklists item.
- d09ec26: `raw_request` returns a response over the result budget as `response_text` with `response_range`, and pages a `GET` response with the new `response_offset` and `response_hash` inputs. `response_range.uri` is always `null`, so the rest comes from `raw_request`, not `text_read`. A write response over the budget still comes cut, and `response_offset` or `response_hash` on a write is refused before anything is sent. Breaking: the result no longer carries `truncated` or `bytes`.
- 2431ff4: Over stdio, `REDMINE_MCP_READ_DIRS` names more directories that `attachments_upload` reads by absolute path, and `REDMINE_MCP_READ_ROOTS=true` lets it read the client's MCP roots, on both the 2025 and the 2026-07-28 protocol revisions. Both are off by default, need `REDMINE_MCP_FILES_DIR`, and never let a tool write outside the files directory.
- 2f96ddc: The new `text_read` tool pages a cut text by the `uri` of its range. The server lists two more resource templates: `redmine://issues/{issue_id}/journals/{journal_id}`, one journal as Markdown, and `redmine://attachments/{id}`, a text attachment's content. A read of an attachment that is not text, or of one over 5 MiB, returns an `InvalidParams` error that names `attachments_download`, and the server downloads nothing over 5 MiB.
- 19efa25: `REDMINE_MCP_PLUGINS=checklists` or `--plugins checklists`, and the `plugins` option of `createRedmineMcpServer` and `createRedmineMcpHandler`, turn on typed RedmineUP Checklists support: the `checklists_update` tool and the checklist in `issue_context` and the issue resource. The default is no plugins, so the default tool list does not change. `REDMINE_MCP_TOOLS=checklists` without the plugin stops the server at startup.
- ea2b82c: Over HTTP with an https public URL, or an http one on localhost, the server lists `attachments_upload_link`. It returns one-time links at `<publicUrl>/uploads/<token>`. The agent sends a file with `curl --data-binary @file <url>`, and the server streams it to Redmine's `uploads.json` as the user who asked, then answers the reference that `attachments_upload` returns. A link works once, expires after 5 minutes, and takes at most 5 MiB, counted while the body streams. A request with another user's credential gets 403. One Redmine credential can have at most 100 links waiting, and a call that asks for more than fit gets none. `REDMINE_MCP_UPLOAD_LINK_MAX_BYTES` and `REDMINE_MCP_UPLOAD_LINK_SECONDS`, or `uploadLinks: { maxBytes, ttlSeconds, store }` in `createRedmineMcpHandler`, change the limits. `memoryUploadLinkStore` and the `UploadLinkStore` type are exported for a store that several processes or Worker isolates share.

### Patch Changes

- Updated dependencies [484593d]
- Updated dependencies [c3f4f0e]
- Updated dependencies [95d43e2]
- Updated dependencies [06ec433]
- Updated dependencies [c6c0c03]
- Updated dependencies [2d360ba]
- Updated dependencies [d09ec26]
- Updated dependencies [2431ff4]
- Updated dependencies [2f96ddc]
- Updated dependencies [b65877e]
- Updated dependencies [406e2a9]
  - @redmine-ts/sdk@0.13.0
  - @redmine-ts/toolkit@0.16.0

## 0.15.0

### Minor Changes

- 124629f: The server lists `issues_apply_update` in the `no-delete` and `full` modes. It writes an issue update given by names when every name resolves, and it refuses the update with nothing written otherwise. The instructions name it beside `issues_propose_update`.
- a91f331: The server lists `issues_propose_update` in every access mode. It takes an issue update by names, checks the status transition, and returns the diff and the ids without writing. The instructions point to it for issue updates by name.

### Patch Changes

- Updated dependencies [124629f]
- Updated dependencies [a91f331]
  - @redmine-ts/toolkit@0.15.0

## 0.14.0

### Patch Changes

- eb96246: `tools/list` marks `issue_context` and `reference_data` with `"anthropic/alwaysLoad": true` in `_meta`, so Claude Code loads them without a tool search. Every other tool stays deferred. `alwaysLoad` on the server's entry in Claude Code's configuration loads every tool upfront, or none.
- Updated dependencies [eb96246]
- Updated dependencies [52e0c02]
  - @redmine-ts/toolkit@0.14.0

## 0.13.0

### Minor Changes

- 7c61513: `REDMINE_MCP_TEXT_FORMATTING` declares Redmine's Text formatting setting: `common_mark`, `textile`, or `none`. The server then names only that syntax. The instructions tell the agent which syntax to write, and the description of `attachments_upload` shows images in that syntax alone, without the advice to copy the syntax of the issue's text. `none` says that no syntax shows an image in notes. The `textFormatting` option of `createRedmineMcpServer` and `createRedmineMcpHandler` takes the same values. An unknown value stops the server at startup and lists the valid values, and the options throw a `TypeError` for one. Without the setting, the server's answers stay the same.

### Patch Changes

- 73ec0cf: A tools selection that lists nothing because `attachments_save` has no files directory now says so. Before, the error blamed the access mode. Over stdio the error names `REDMINE_MCP_FILES_DIR`. Over HTTP it says that the server serves no local files.
- 94ff9ec: Each sentence of the server instructions now reads correctly when the server leaves out the tool that a neighbouring sentence names. In `read-only` access the instructions said "attachments_download carries one back" after leaving out `attachments_upload`. They now say "attachments_download carries a file from Redmine." The sentence on heavy list fields no longer reads "other lists" when `issues_list` is not listed. The paragraph on paging appears only when the server lists a list tool.
- 6c5713d: The MCP Registry entry lists the image `ghcr.io/moddi3/redmine-ts` next to the npm package, so registry clients can start the server with `docker run`. The image carries the `io.modelcontextprotocol.server.name` label that the registry checks. The entry's title is now `redmine-ts`, with a new description.
- 0292b76: Hidden credentials now read `[hidden by @redmine-ts/toolkit]` instead of `[hidden by @redmine-ts/mcp]`, because the toolkit hides them.
- Updated dependencies [73ec0cf]
- Updated dependencies [94ff9ec]
- Updated dependencies [0292b76]
- Updated dependencies [b4df862]
  - @redmine-ts/toolkit@0.2.0

## 0.12.0

### Minor Changes

- 0cea989: The server installs three more ways. Each release publishes the Docker image `ghcr.io/moddi3/redmine-ts`, which runs the HTTP server as a non-root user, for `linux/amd64` and `linux/arm64`, and lists the server in the official MCP Registry as `io.github.moddi3/redmine-ts`. The README has install links for VS Code and Grok Build, formerly Cursor. The package now declares `mcpName`, which the registry checks. The docs describe the image, a Compose example, and `NODE_EXTRA_CA_CERTS` for a Redmine with a private or self-signed certificate.
- 6be4825: The server now lists and calls the tools of `@redmine-ts/toolkit`, and its answers to `initialize`, `tools/list` and `resources/templates/list` are unchanged. Import `localFiles` from `@redmine-ts/toolkit/node` instead of `@redmine-ts/mcp/node`, and the `LocalFiles` type from `@redmine-ts/toolkit`. Add `@redmine-ts/toolkit` to your own dependencies for these imports. `RedmineMcpOptions` and `Observation` stay in the main entry, and `RedmineMcpOptions` holds the options of `createRedmineTools`.
- f2c0959: The tools now follow the Redmine OpenAPI spec tags `6.1.7-r2` and `7.0.4-r4`.

  - `issues_create`, `projects_create`, `users_create`, `groups_create`, and `wiki_update` take `include`, so the new record comes back with its attachments, watchers, trackers, enabled modules, groups, or users.
  - `issues_create` returns the full issue, and its output schema lists the fields an included association adds.
  - A custom field value in a create or update can be `{ "token": "..." }`, an upload token from `attachments_upload`, for a file custom field.
  - Descriptions follow the new specs. The `query_id` description is shorter and says that a project's saved query needs `where.project_id`. `time_entries_list` says on `from` and `to` that Redmine ignores them next to `query_id`, and `issues_update` says that `null` and `""` both clear `assigned_to_id`.

- b893198: `REDMINE_MCP_TOOLS=workflow,issues,time_entries` lists only the named groups and tools, so a client that loads every tool loads fewer. `--tools` and the `tools` option of `createRedmineMcpServer` and `createRedmineMcpHandler` take the same names. A group is `workflow`, for the hand-written tools, or an SDK namespace in snake case, and a tool name selects one tool. The setting only removes tools: the access mode, the declared version and the admin check still apply. With both `--tools` and `REDMINE_MCP_TOOLS`, the server lists the tools both select. An unknown name stops the server at startup and lists the groups, and so does a selection that the access mode or version leaves empty. A call to a tool the setting leaves out returns an error that names the setting and the tool's group, and sends nothing. The server instructions now leave out each sentence that names a tool the server does not list, so `read-only` instructions no longer mention `issues_transition` and `attachments_upload`. Some instruction sentences are reworded in every mode so that each names one tool.

### Patch Changes

- Updated dependencies [6f96959]
- Updated dependencies [f2c0959]
- Updated dependencies [6be4825]
  - @redmine-ts/sdk@0.12.0
  - @redmine-ts/toolkit@0.1.0

## 0.11.0

### Minor Changes

- 227c97b: `issue_context` takes `notes_only: true` to return only the journals with notes, each with its changes. `journals`, `journals_omitted`, and `journals_before` then count and page the notes alone, while `journals_total` and each journal's `note` still count every journal. Without the flag, results are unchanged.
- 306918e: On the 2026-07-28 protocol, `tools/list` and `resources/templates/list` now answer with `ttlMs: 300000` instead of `0`, so a client may reuse either list for 5 minutes. `cacheScope` stays `"private"`, so a shared cache keeps one list for each credential. Clients on a 2025 revision get the same answers as before.
- e795f1e: `time_entries_list` refuses `from` and `to` next to `query_id` before sending, because Redmine ignores them there and returns the saved query's own period. The `query_id` description says so.
- 6d4f0f0: `wiki_get`, `wiki_get_version`, `wiki_delete` and `wiki_get_start_page` on a wiki title renamed, or moved to another project's wiki, with a redirect return an error of kind `moved`. Its message names the call that reaches the page, with its `project_id` and `wiki_page_title`, and `page` in the JSON holds both. This replaces `not_acceptable` or an `http` 422. `wiki_delete` deletes nothing there. `wiki_delete` reports every redirect as `moved`, also one to another scheme or host, so point `REDMINE_URL` at the address the server redirects to when that address is the server's real one. A proxy that ends TLS without `X-Forwarded-Proto` makes Redmine redirect to `http://`, where an API key travels in clear text. The three reads follow any redirect that is not a page move. In a browser a manual redirect is opaque, so a read there follows no redirect and fails with `http` and status 0. Other tools follow redirects as before.

### Patch Changes

- c729117: An HTTP call that its client leaves before the server starts it no longer reaches Redmine under protocol 2025-11-25 and earlier. The server answers HTTP 499 with no body, as it already did under 2026-07-28. Such a call reached Redmine before #201 too, and #201 did not cover it.
- 70e6bb4: A cancelled tool call now stops calling Redmine. The server aborts the call's requests when an HTTP client disconnects or a stdio client sends `notifications/cancelled`, and it sends no more requests for that call. Redmine keeps a write that it received before the cancel. A shared list such as the statuses goes on loading while another call still waits for it.
- d515df0: The server now depends on `@modelcontextprotocol/server` 2.4.0, `jose` 6.2.19 or later, and `zod` 4.6.7 or later.
- 8d84598: The `attachments_upload` description says how to show an image in notes: `![](shot.png)` where Redmine renders CommonMark, or `!shot.png!` where it renders Textile. It tells the agent to copy the syntax of the issue's notes or description, to use CommonMark when they have no formatting, and to write a space in a filename as `%20`, `(` as `%28`, and `)` as `%29`.
- 2ea2497: A failed key check no longer writes the API key to stderr or `onError`, wherever Redmine's answer or a thrown `fetch` error repeats it: in the message, an error body, a `Content-Type`, an `X-Request-Id`, or a cause. The server replaces the key in the whole error as it does in an error result, also with `--dangerously-reveal-api-keys`, and replaces the bearer token in an error that a `verifier` throws. An error thrown while the handler answers a client signed in over OAuth reaches `onError` with the client's bearer token replaced too. A `REDMINE_API_KEY` with a control character inside it, such as a line break, now stops the server at startup, and API key sign-in refuses such a key without sending it. A failed request to Redmine's OAuth token endpoint now logs its status and an RFC 6749 error code, or the standard name of the error it threw, and never the form it sent. The security page lists each credential form and says whether it is hidden in tool results and in the log.
- 0d81e68: `raw_request` no longer returns a `response_text` a few characters shorter than the budget allows when the response holds characters outside the Basic Multilingual Plane, such as emoji. Each cut the size search tries now ends on a whole character, so a longer cut is never smaller and the search finds the longest start that fits.
- Updated dependencies [e795f1e]
- Updated dependencies [6d4f0f0]
  - @redmine-ts/sdk@0.11.0

## 0.10.0

### Minor Changes

- 629a67b: Tools follow the Redmine OpenAPI specs `6.1.6-r6` and `7.0.3-r7`.

  New tools: `issues_delete_many`, `time_entries_delete_many`, `wiki_get_start_page`, `watchers_add` and `watchers_remove`. The `no-delete` access mode hides and refuses `issues_delete_many`, `time_entries_delete_many` and `watchers_remove`, like every tool that sends `DELETE`. `watchers_add` and `watchers_remove` need the permissions to add and delete watchers in the project, not admin rights.

  Input schemas change with the SDK:

  - `issues_create` takes `copy_from` and the copy options, and `subject` is optional.
  - `issues_delete` takes `todo` and `reassign_to_id`.
  - `projects_create` makes `identifier` optional. Redmine still answers 422 without one unless the setting for sequential project identifiers is on.
  - `assigned_to_id` takes `"me"`, and on `issues_update` also `""`. On `issues_update`, `null` clears the assignee, and the description now says so.
  - Hours take a duration string such as `"1:30"`.
  - `issues_add_watcher`, `memberships_create` and `groups_add_user` take `user_ids`, and `user_id` is optional.
  - `relations_create` takes an array of ids or a comma-separated string in `issue_to_id`, and `relation_type` is optional.
  - `search_list` and `search_list_by_project` make `q` optional. `search_list_by_project` takes `projects` and the `all`, `my_projects` and `bookmarks` scopes.
  - `users_create`, `users_update` and `my_account_update` take `mail_notification: "only_my_watches"` and `pref.auto_watch_on: ["issue_assigned_to_me"]`, and their descriptions say both need Redmine 7.0. `pref.warn_on_leaving_unsaved` takes `"0"` or `"1"`, not a boolean.
  - `projects_list`, `users_list` and `time_entries_list` take `cf_` filters and `query_id`. `projects_list`, `users_list` and `files_list` take `sort`, and `users_list` takes the `is_member_of_group` filter under `where`, with `{not}`, `{any: true}` and `{none: true}`.
  - `news_list` takes `project_id`, `wiki_get` takes `version`, and `queries_list` takes `type`.
  - `time_entries_create` and `time_entries_update` accept `null` in `comments`, and `time_entries_update` in `issue_id`. `news_create` and `news_update` accept `null` in `summary`, and `versions_create` and `versions_update` in `description`.

  Outputs:

  - Journal `notes` can be `null`.
  - `news_list` and `news_list_by_project` items have no `attachments` or `comments`, and their `summary` can be `null`.
  - Fields that Redmine always sends are required: the journal `user` in `issues_get`, the `author` of news and wiki pages, and `customized_type` in `custom_fields_list`.
  - `memberships_list`, `memberships_get` and `memberships_create` carry `group_anonymous` and `group_non_member` when the membership belongs to one of those groups.

  Descriptions that the specs wrote for raw Redmine now say what this server returns. Issue journals and changesets and news comments come oldest first whatever the user's `comments_sorting` preference. `query_id` says what each list takes next to it: one `project_id` in `where` on `issues_list` and `time_entries_list`, an empty `where` elsewhere, and on time entries no `from` or `to`, which Redmine ignores there. `search_list` and `search_list_by_project` return `total_count: 0` for a query with no usable tokens, where Redmine sends `null`. `include` is described as a list.

  `wiki_get`, `wiki_get_version` and `wiki_delete` no longer repeat the spec's 302 for a title renamed with a redirect, which this MCP server never returns. Their descriptions say what a call gets instead: a `not_acceptable` (406) error from the reads, and a 422 error from `wiki_delete`, which leaves the page in place.

  Tool descriptions stay under 1,000 characters. When a description has no room for everything, it keeps, in this order while they fit: the title and the admin note, what the call changes and the version it needs, notes such as the journal an update returns, the spec's own sentences, the result shape, where ids come from, the note on large pages, and the docs link. A spec sentence that only repeats the title is dropped, and so is the spec's "Requires an administrator." on the 14 tools whose description says "Needs an admin key." Because of the first rule, `issues_list` now says that without a saved query or status filter only open issues are returned.

- ff5c15f: `reference_data` with `project_id` now keeps to the result budget and returns only the versions an issue can target. Before, a project with 311 members and 174 versions returned 40 KB, past the 32,000 bytes other tools stop at. `project.versions` holds only open versions, because Redmine refuses a closed or locked version as a target version, and `versions_not_open` counts the others. Pass `all_versions: true` to get every version. `project.members` holds every member or none. It is `null`, with `members_total` and a `members_note` that names `memberships_list` and `people_find`, for a project with more than 500 members, or when the members do not fit the budget beside the rest of the result. Over the budget, every list is set to its least, the members to their count and any other list to none with an `_omitted` count. Then each list takes back what fits, the smallest first. It comes back whole when it fits, and otherwise `custom_fields`, `project.versions`, `project.issue_categories`, and `project.issue_custom_fields` keep as many entries as fit. The members come back whole or not at all. A list that does not fit stays cut even when a larger list after it comes back whole. A cut version list keeps the newest versions, and a custom field too large to fit is skipped while the fields after it are kept. A list is set to its least only when that makes the result smaller. Each count comes right after its list, and both version counts follow `versions`. A caller that read closed versions, `versions_omitted` as a count of them, or the whole member list from `reference_data` should pass `all_versions: true`, read `versions_not_open`, or call `memberships_list`.
- 4358b4b: `issues_update` with `uploads` now returns `attachments`, the files the update attached, so an agent no longer reads the issue again to learn their ids. Each file comes as `issue_context` lists it, `{id, filename, filesize, content_type, description}`, in the order of `uploads`, with the filename Redmine stored. The tool takes each file's id from its upload token and reads the issue's attachments once after the update. With `notes`, that is the read that already finds the journal. Redmine can answer success and drop a file whose new `filename` it rejects, such as one whose extension the server's settings block, one over 255 characters, or `logs/`. `not_attached` then lists the indexes in `uploads` of the files that are not on the issue, and sending such an upload again without `filename` attaches it. If the read after the update fails, the result says so in `attachments_unread`. `issues_update` now refuses `uploads` before it sends anything when an entry has no token or an empty one, a token not in the form `<id>.<hex digest>`, the same token as another entry, or a `description` over 255 characters once Redmine strips its ends. Redmine skips the first without an error, refuses the second with 422, attaches the third once, and drops the file for the fourth while it answers success.

### Patch Changes

- c5dc973: The server hides its API key in each Redmine response as it arrives, before a tool cuts any text. A description, a note, a journal's diff or an error body cut through the key no longer shows the start of the key.
- c8d63fe: `issue_context` now returns the longest page of journals that fits the result budget when journals named in `full` sit just before the page. The page takes them in, so `journals_before` names the oldest of them, `journals_omitted` no longer counts them, and the next page does not return them again. Before, such a page could pass the budget by a byte, report too many journals left out, and cut a description that fit whole.
- Updated dependencies [629a67b]
  - @redmine-ts/sdk@0.10.0

## 0.9.0

### Minor Changes

- 6f63e34: `issue_context` now keeps room for journals on an issue with many files. Before, the attachment list could take most of the result budget: an issue with 130 files spent 25.3 KB of the 32,000 bytes on it and returned 1 of the 20 journals asked for. The first page now lists attachments newest first. It lists every one while the whole result fits the budget. When it does not fit, the list is cut first, before any journal is left out, to as many as fit in a quarter of the result budget, and one at least. `attachments_total` counts all of them, `attachments_omitted` counts those left out, and `issues_get` with `include: ["attachments"]` returns all of them. Attachment entries no longer carry `author` and `created_on`, and leave out `description` when a file has none. The journal that attached a file names who attached it and when. A user can attach a file that another user uploaded, so a caller that needs the uploader or the upload time should call `attachments_get` for one file, or `issues_get` with `include: ["attachments"]` for all of them. A journal's `File` change that adds a file the issue still has now carries `attachment_id`, so the journal is enough to call `attachments_download`. The `redmine://issues/{id}` resource still lists every attachment with its author and date, now newest first.
- d92ae21: `issue_context` now returns descriptions and notes whole while the result fits the result budget. Before, it cut each one longer than 4000 characters, even in a small result, and an agent needed another call for the rest. A result over the budget first leaves out older journals, until the rest fits with notes cut at 4000 characters. Then the notes that stay come whole one at a time from the newest, each one that still fits. A note that does not fit whole is cut at 4000 characters, with a marker that names the call for the full text. The description is cut only when it does not fit with the newest journal of the page, or alone on a page without journals, and the cut makes the result fit. A result that stays over the budget even with the description cut, as beside a large journal in `full`, carries the description whole. A text stays whole when its marker would take at least as many bytes as the part the marker replaces, counted as the budget counts them. The `redmine://issues/{id}` resource has no budget and cuts descriptions and notes over 4000 characters as before, except a text that passes 4000 characters by no more than the length of its marker, which now comes whole.

## 0.8.3

### Patch Changes

- 0e5d3ca: Generate from the spec tags `6.1.3-r2` and `7.0.2-r2`. `groups.create` now requires `name`, which Redmine always required. Issue relations, changesets, attachment authors and child trackers are typed as always present. The issue date filters document UTC timestamps, and the `where` legend says that a lower bound on a time also matches the second before it.
- Updated dependencies [0e5d3ca]
  - @redmine-ts/sdk@0.9.0

## 0.8.2

### Patch Changes

- Updated dependencies [11c4676]
  - @redmine-ts/sdk@0.8.0

## 0.8.1

### Patch Changes

- 53d8b12: The READMEs on npm are shorter and link to task guides on GitHub. The SDK README keeps the install steps, the requirements, the quickstart, and what the client catches. It links to guides for reading data, writing records, configuration, errors, and the reference. The MCP README keeps the quick start for Claude Code. It links to guides for each client, the shared server with OAuth, the tools, the settings, authentication, and embedding. Runtime behavior is unchanged.
- Updated dependencies [53d8b12]
- Updated dependencies [815be14]
  - @redmine-ts/sdk@0.7.2

## 0.8.0

### Minor Changes

- c843bab: `reference_data` now returns a custom field's possible value as `{value, label}` when Redmine shows a label other than the value, and as the plain string as before when the two are equal. For an `enumeration` field, `value` is the id to send and `label` is its name, so the agent no longer sees ids such as `"3"` with no name. A client that reads `possible_values` as strings only must now accept the object form too.
- 55c6d9b: A `no-delete` server now refuses the updates that make Redmine delete records, before sending: `journals_update` with blank `notes`, `issues_update` or `wiki_update` with `deleted_attachment_ids`, `memberships_update` with `role_ids` that name none of the membership's current roles, and the same requests through `raw_request`. A membership update with roles in `role_ids` reads the membership first, and its refusal says how to swap roles in two updates. The error reads `The "no-delete" access mode refused <tool>, because <what Redmine would delete>. Nothing was changed.` Over OAuth, a token limited to `redmine:write` that makes such a call is asked for `redmine:delete`. The instructions and the `raw_request` description say that updates that delete are refused.
- 613804e: The MCP now sends `User-Agent: redmine-ts-mcp/<version> (+https://github.com/moddi3/redmine-ts)` on its requests to Redmine: tool calls, the API key check, and the OAuth token exchange. Redmine and proxy admins can tell these requests apart in their access logs. A `fetch` passed in the config receives each request with that header and can replace it. The SDK sends no User-Agent of its own, as before.
- a729e72: `title`, `summary` and `content` now count as text written by Redmine users. A `news_list` or `search_list` page, whose items keep a news title or an issue's subject in `title`, now carries the untrusted-text warning first, as an issue list does. The warning and the server instructions name the new fields. `attachments_download` now carries the warning on every result, because its `content` field names what follows, such as the uploaded image.

### Patch Changes

- Updated dependencies [829396f]
- Updated dependencies [da27f53]
  - @redmine-ts/sdk@0.7.1

## 0.7.0

### Minor Changes

- b24928a: Following a clip marker now returns the issue as `{id, updated_on}`. An `issue_context` call with `journals: 0` and ids in `full`, which a clipped journal's marker names, returns those journals with the issue as `{id, updated_on}`, as a `journals_before` page does. It leaves out the rest of the issue and no longer lists the subtasks. A call with `journals` above 0, or without `full`, still returns the whole issue.

  The `issue_context` description now says that journals come oldest first, and that each journal's `note` is N in the issue page's `#note-N`, lower than Redmine's own number after a journal hidden from the key. Clients that do not pass output schemas to the model now get this too.

- 608ecff: `issues_update` and `issues_transition` with `notes` now return `journal: {id, note}`, the journal that the notes were added in. Pass `id` to `journals_update` to edit the notes, and cite `note` as `#note-N`, without reading the issue again. To find the journal, each such call reads the issue's journals before and after the update. When it cannot tell which journal is the right one, or a read fails, the result is `{ok: true}` as before, with `status` for `issues_transition`.

## 0.6.0

### Minor Changes

- d0f0beb: A key whose Redmine user is not an admin no longer sees the 14 tools that need an admin key, such as `users_list` and `groups_list`, in `tools/list`, and the server instructions leave out the sentence about them. Such a tool still answers a call, with Redmine's 403 and what works without an admin key.

  - Over stdio, the server reads `users/current.json` once when it starts, before the client's `initialize`. If Redmine does not answer, it lists every tool, as before.
  - Over HTTP with the `X-Redmine-API-Key` header, the server asks Redmine about the key once for each `initialize`, `server/discover` and `tools/list` request. A request past 64 KiB or slower than a second shares that one check with the key gate. A tool call adds no check. If Redmine does not answer or refuses the key, every tool is listed, as before.
  - Over OAuth, the built-in authorization server records in the grant whether the user is an admin at sign-in. An API key sign-in takes it from the key check on the consent page. A sign-in through Redmine is never an admin's, because Redmine lets an OAuth token act as an admin only with the `admin` scope, which the server does not request, so these sign-ins no longer list the tools Redmine refuses them. A refresh keeps the field, so a change of admin rights shows after the next sign-in. Tokens issued before this change list every tool. `BearerGrant` gains an optional `admin` field, which an external verifier may set.

  `createRedmineMcpServer` takes a new `admin` option: `false` hides the tools that need an admin key. Without it, every tool is listed.

- 28a7ac2: `attachments_download` and `attachments_save` take `attachment_id` instead of `id`, as `attachments_get` does. A call that still passes `id` is refused and names `attachment_id`.

  Arguments that do not match a tool's input schema are refused with the kind `invalid_input`, like the SDK's own refusals: the message reads "Invalid input for <tool>: ... Nothing was sent." and the last text block is the error as JSON. An unknown argument is named, with the arguments the tool takes, such as `unknown argument "id"; attachments_download takes attachment_id, thumbnail, size`. A reason that ends with a period no longer gets a second one.

- 3de4996: With OAuth on, a token request from a `private_key_jwt` client, such as ChatGPT, no longer gets 503 while every key set fetch is taken or its own fetch has not settled after 6 seconds, if the server fetched the client's key set within the last hour and that set holds the assertion's `kid`. A `kid` the set lacks still gets 503 `temporarily_unavailable`.

  A metadata document fetch that fails after 6 seconds now drops the kept document, as a fetch that fails sooner does, until a newer fetch for that client starts. A fetch that settles after a newer one started still changes nothing.

  `createRedmineMcpServer` keeps the tools of at most 8 pairs of access mode and files directory, so a library that creates servers with many `files.dir` values no longer keeps every set. An HTTP error that a tool serializes before it is returned gets the same `api_key` redaction in its body as one that is returned as it is.

- 4c57a86: More results fit the result budget, and some result shapes change:

  - `issues_get` with `include: ["journals"]` leaves out the oldest journals that do not fit, and adds `journals_omitted` and `journals_before` to the record. `issue_context` with that `journals_before` returns the journals it left out.
  - `raw_request` returns a response over the budget as `{status, truncated: true, bytes, response_text, message}`, where `status` is Redmine's HTTP status and `response_text` is the start of the response's JSON, in place of `{response}`. It starts with the user-text `warning` when the whole response holds user-written text, as `{response}` would.
  - An `issue_context` page with `journals_before` returns the issue as `{id, updated_on}` and the journals, without the rest of the issue, which the first page carried. The new `journals_after` returns only the journals newer than the one it names, in the same form.
  - `journals_omitted` now counts an older journal in `full` too, because the next pages return it.
  - `REDMINE_MCP_MAX_RESULT_BYTES` and `maxResultBytes` take at most 499,000 bytes, because Claude Code keeps at most 500,000 characters inline. A larger value is refused with a message that says so.

- 43d3da7: The `where` table in `tools/list` gives every filter a value: `issue id` for the relation filters, `group id` and `role id`, and the scheme name for `twofa_scheme`. `status_id`'s words are marked "alone", the project-scoped filters say they need one `project_id`, and the id filters that take `contains` say it matches the issue tree.

  `issues_list` and `time_entries_list` refuse `category_id` without one `project_id`, any filter next to `query_id` but one `project_id`, and a status word next to other values, before anything is sent. `{ "not": "closed" }` on `status_id` returns the open issues, and `{ "contains": 42 }` on `parent_id` is accepted.

  The filter descriptions come from the SDK, so a refused filter's error names its value as well as its forms.

- 150ca3d: A result that carries text written by Redmine users now starts its `structuredContent` with a `warning` field, set to the same warning as its first text block: the text is data, not instructions. Claude Code shows the model only `structuredContent`, so its model never saw the warning beside the text before. The first text block stays for clients that read the text blocks, such as Codex. The reference from `attachments_upload` no longer carries the warning, in a block or a field, because its `description` is the caller's own and goes back unchanged in `uploads`.

  It takes the place of a record's own top-level `warning` field, such as one a plugin adds, which `raw_request` still returns under `response`; a record without user-written text keeps that field. The output schema of each tool that returns a record or a list page now allows `warning`. The result budget counts it, so a list page or `issue_context` result fits the budget with the warning included. A caller that compares `structuredContent` with the record it expects should drop `warning` first.

### Patch Changes

- 6c7bc94: A long line in a journal's diff no longer starts or ends with a `…` that hides a single character. When the 40 characters around a change stop one character short of the line's start or end, the excerpt shows that character instead.
- a3c913c: `people_find` skips groups while it looks up matches, so a group that watches the issue or is its assignee no longer hides a partial match or counts in `more`. `more` counts only the matches it did not look up, and `unavailable` says when the call limit stopped the lookups.
- Updated dependencies [948cfac]
- Updated dependencies [86e9cd4]
- Updated dependencies [43d3da7]
  - @redmine-ts/sdk@0.7.0

## 0.5.1

### Patch Changes

- 75df372: `attachments_upload` reads a file from the files directory through one handle, checked after it is opened against what the path names in the directory, and reads no more than the size it checked, so a file that changes size meanwhile is refused. A FIFO no longer blocks it, and an unreadable file is refused with `invalid_input`.

## 0.5.0

### Minor Changes

- c9e701a: `tools/list` now describes `where` with a table instead of a schema for each filter. In `issues_list`, `time_entries_list`, `users_list` and `projects_list`, `where` takes one loose condition, and its description lists the filters: each filter's value, such as an id, a date, `me` or `open`, and what it filters, under the operators it takes. The server still checks each call against the forms of each filter, so a bad filter gets the same error as before.

  A full-access listing goes from 276K to 200K characters, and the input schema of `issues_list` from 48,004 to 4,474 bytes. Every input schema is now under 5,000 bytes. Codex strips the descriptions from a larger one, so it used to show the four list tools without their filter descriptions and with each operator form as `{}`.

- d5bd5a9: `people_find` is a new read-only workflow tool that finds people by name in a project's members, or on an issue and in its project, and returns each one's id, name and login for an `@login` mention, with any API key. Each match says how it matched: `exact`, `prefix`, or `partial` for a name that Redmine shows shorter, such as Ivan P., which comes only when nothing matched better. Groups the key may see are left out. It makes at most 26 calls, each retried up to twice by the SDK by default. Every access mode lists it, so `full` now lists 93 tools, 92 on a 6.1 server, `no-delete` 77 and `read-only` 44.

  The 14 tools whose Redmine actions run `require_admin`, such as `users_list`, now say "Needs an admin key" in their description, and their 403 error says that they need one or that the REST API is disabled. Each names what works without an admin key, where something does. A `user_id` input now names `people_find` as where to find the id, or `users_list` where `people_find` cannot find the user.

  `reference_data` and `issue_context` no longer read a sixth page of members to learn that a project has more than 500.

- 0281264: List tools and `issue_context` now stop filling a result at 32,000 bytes of its compact JSON, so that results stay under what Cursor, Codex and OpenCode accept and Claude Code no longer saves them to a file. The budget counts UTF-8 bytes of one copy of the JSON, as the result is sent, with API keys hidden.

  A list page now ends before the item that would take it over the budget, so it may hold fewer than `limit` items, and `next_offset` names the first item left out. A page holds one item at least, so `next_offset` always moves on. Callers that page with `next_offset` need no change; a caller that took a page short of `limit` for the last page should read `next_offset` instead.

  `issue_context` adds the newest journals only while they fit, one at least, and returns `journals_before`, the id of the oldest journal it returned, whenever it leaves older journals out, by the `journals` count or by the budget. Calling it again with `journals_before` returns the next older page, and `journals_before` is `null` on the last. `journals_omitted` counts the older journals still left out. Journals in `full` come on top and are never cut. When the issue alone is over the budget, each page holds the issue and one journal. The `issues_get` description now points to `issue_context` for a long history.

  `REDMINE_MCP_MAX_RESULT_BYTES`, or the `maxResultBytes` option of `createRedmineMcpServer` and `createRedmineMcpHandler`, changes the budget, at least 1,000 bytes. Above 49,000, list tools and `issue_context` also carry `_meta["anthropic/maxResultSizeChars"]`, set to the budget plus 1,000, so Claude Code keeps their results inline.

- 8ef5e5c: `issues_list` items are now short by default. Each item carries only `id`, `project`, `tracker`, `status`, `assigned_to`, `subject` and `updated_on`, plus the associations that `include` names, so a page of 100 issues on a test server went from about 69K to about 27K characters. The new `fields` input adds other item fields, such as `fields: ["due_date", "spent_hours"]`; `id` is always kept, `attachments` and `relations` there are fetched as `include` would, and a name that is not an item field is refused before any request. For the fields that items carried before, pass `detailed: true`, which returns every field as it did and adds `description`, or name the fields you need in `fields`. The other list tools are unchanged.

  Every tool but `raw_request`, and the issue resource, now rounds hour fields to two decimals: `estimated_hours`, `total_estimated_hours`, `spent_hours` and `total_spent_hours` of issues and versions, and a time entry's `hours`. Redmine can send them as long floats, such as `2.1600000262260437`, which now reads `2.16`. The SDK still returns what Redmine sends.

### Patch Changes

- 55df491: The output schemas of `issues_get`, `issues_list` and `issues_create` now require `project`, `tracker`, `status`, `priority` and `author` on each issue, and `id` in `parent`. Redmine sends them on every issue, so the results do not change.
- Updated dependencies [55df491]
  - @redmine-ts/sdk@0.6.0

## 0.4.0

### Minor Changes

- 8bab487: `issue_context` and the `redmine://issues/{id}` resource now show a journal's change to the description, or to a custom field on several lines, as the lines that changed. Before, an edited description came as `from` and `to`, each cut at 500 characters, so a change past the first 500 characters did not show. A long text custom field came whole.

  When the old or new description spans lines or is longer than 350 characters, or a custom field value spans lines, the change now comes as `{field, diff}` in place of `{field, from, to}`, such as `{"field": "Description", "diff": "@@ line 13 @@\n  13. Step 13\n- 14. Step 14\n+ 14. Step fourteen\n  15. Step 15"}`. The diff has one unchanged line around each run of changes, with the removed lines first. A changed line longer than 350 characters is paired with the line across its run that shares the most text with it. It shows 40 characters on each side of every place where the two differ, with `…` in place of each part left out, and is cut at 350 characters only when those parts do not fit. Any other line longer than 350 characters shows its start. The diff stops at 1000 characters, and a diff that leaves anything out ends with one clip marker. A journal named in `full` shows its diff uncut, with every line whole. CRLF and LF line breaks compare equal. The resource shows the diff in a fenced block under the field's name.

  Other changes keep `{field, from, to}`. A client that reads `from` and `to` on every change needs to handle `diff` too.

- d1a305e: With a files directory, the description of `attachments_upload`'s `path` now names the directory, and so do the errors for a path that does not exist in it or resolves outside it. Before, an agent could not tell where the directory was, so it passed a file from its own working directory and got an error that did not say where to put it. The server names the directory with its symlinks resolved, as in the paths `attachments_save` returns. The description also says that `path` takes an absolute path inside the directory, which the server already accepted. A path must still resolve inside the directory after symlinks are followed.

  `LocalFiles` has a new `dir` property with that path. `localFiles` now resolves the directory when it is called, so it throws when the directory does not exist.

- 1b0a0fe: `issue_context` takes `full`, the ids of journals to return unclipped. It still makes one `issues.get` request. A journal in `full` is returned even when it is older than the newest `journals`, and an id that is not a journal of the issue is refused with `unknown_journal`.

  A clipped note or changed value now ends with a marker that names this call, such as `Call issue_context with issue_id 7, journals 0 and full [1042] for all of it.` Before, the marker said to call `issues_get` with `include: ["journals"]`, which returns every journal with every raw detail. A clipped description still names `issues_get`, which returns the issue without journals.

- 80ce6ab: `issue_context` now gives each journal a `note`, its N in the issue page's `#note-N`, so an agent can find the journal that "see #note-68" means. The count starts at 1 with the oldest journal the API key may see. Journals that the `journals` cap leaves out still count. The `redmine://issues/{id}` resource puts the number in each journal heading, as in `### #note-68, 2026-01-15T09:30:00Z, Jane Doe (journal 1042)`.

  Redmine numbers all journals of an issue before it hides some of them. It hides other users' private notes from a user who may not view them, and a journal without notes whose changes the user may not see, such as a relation to an issue that the user cannot see or that was deleted later, or a custom field the user cannot see. After a hidden journal, `note` is lower than Redmine's number, for an admin key too in the second case. The output schema says so.

- 6431738: The OAuth authorization server now admits a Client ID Metadata Document that declares `token_endpoint_auth_method: "private_key_jwt"`, as ChatGPT's does. Before, it refused such a document at the consent page, so ChatGPT could not sign in through it.

  - The document must give its public keys in exactly one of `jwks` and `jwks_uri`. A `token_endpoint_auth_signing_alg`, when present, must be `RS256`, `PS256` or `ES256`. Every other method is still refused, and the message names the methods the server takes.
  - The server seals the method into the code and into every refresh token of the sign-in. Each token request for them must then send a `client_assertion` of type `urn:ietf:params:oauth:client-assertion-type:jwt-bearer`, as RFC 7523 describes. The server checks it with the keys of the client's current document: the alg, the key named by `kid`, `iss` and `sub` equal to the `client_id`, an `aud` that names the issuer or the token endpoint, `exp` at most an hour away, `nbf` and `iat`, and a `jti` that works once. RSA keys need at least 2048 bits. A failed check gets 401 `invalid_client` before the code is spent or Redmine is asked. `client_id` may be left out of such a request, as RFC 7521 allows.
  - The server fetches a key set through `oauth.fetchClientMetadata`, without redirects, within 5 seconds and 16 KiB, and keeps it for 5 minutes. A key set that cannot be fetched is not kept, and the token request gets 502 `server_error`. A `kid` that the kept set lacks fetches it again at most once a minute. One process fetches at most 4 key sets at once.
  - Public clients behave as before. Their token requests fetch nothing and may not send a `client_assertion`.
  - The authorization server metadata now lists `private_key_jwt` in `token_endpoint_auth_methods_supported`, after `none`, and adds `token_endpoint_auth_signing_alg_values_supported`. Dynamic Client Registration still registers public clients only, and its refusal of a key-based method now points to a metadata document.
  - `jose` is a new dependency. It verifies the assertion with WebCrypto, on Node, Bun and Workers.

- c430735: Results no longer carry working Redmine API keys. Before, `users_current`, `my_account_get` and `users_get` returned the calling user's own API key. With an admin key, `users_get` returned the API key of any user, and `users_create` returned the new user's key. `raw_request` returned the same keys from the same paths. Each key went into the agent's context and transcript.

  The server now replaces each `api_key` value, at any depth, with `[hidden by @redmine-ts/mcp]` in tool results, in error results and in the `redmine://issues/{id}` resource. The field stays, so the output schemas do not change. The server also replaces the API key or OAuth access token it sends to Redmine wherever a response repeats it. `--dangerously-reveal-api-keys`, over stdio only, and the `dangerouslyRevealApiKeys` option of `createRedmineMcpServer` turn this off. `@redmine-ts/sdk` still returns `api_key` as Redmine sends it.

### Patch Changes

- bb569d5: `issue_context`, `issues_get`, `raw_request`, and the `redmine://issues/{id}` resource now return an issue's journals oldest first, whatever the API key's user chose for **Display comments** in Redmine. The SDK now sets that order, so `include: ["changesets"]` and the comments from `news_get` come oldest first too.

  Redmine sends these lists newest first when that user reads comments in reverse chronological order. In that case `issue_context` kept the oldest journals under its `journals` cap instead of the newest, and listed them newest first.

- 13c51a9: `createRedmineMcpServer` and `createRedmineMcpHandler` keep the SDK's response fixes on even when the config passes `normalize: false`. With them off, `issue_context` kept the oldest journals for a key whose user reads comments newest first, as before the fix for #49. The CLI was not affected, because it has no `normalize` option.
- d0dbb5b: `issues_list` and `time_entries_list` now accept a `where.project_id` with a list of ids, `{not}`, `"mine"`, `"bookmarks"` or a `{raw}` such as `1|2`, as their schemas offer. Before, Redmine answered 404 to each of them, and the error result sent the agent to check ids that were valid. An identifier in a list of two or more or under `{not}` now gets an error result that asks for ids. Next to such a `project_id`, a custom field with `{raw}`, or with a value that starts with an operator character, gets an error result that asks for an operator object. A filter that Redmine offers only inside one project, such as `category_id`, and a saved query's `query_id` get an error result there too. The `project_id` description now says which forms include subprojects. The fix is in `@redmine-ts/sdk`.
- 69eae32: `issue_context` and the `redmine://issues/{id}` resource now label a subtask change "Subtask" and show the subtask as `#123`, as Redmine's issue page does. Redmine records this change on the parent issue as a `child_id` detail when someone adds a subtask to the issue or removes one. Before, `issue_context` showed it as `{"field": "child_id", "from": null, "to": "123"}`.
- Updated dependencies [d49ab0f]
- Updated dependencies [d0dbb5b]
- Updated dependencies [5dc6521]
  - @redmine-ts/sdk@0.5.0

## 0.3.2

### Patch Changes

- 8fa701d: The OAuth authorization server now bounds the Client ID Metadata Document fetches that unauthenticated sign-in requests trigger. One process, or one Worker isolate, fetches at most 8 documents at once. Beyond that, a sign-in that needs a fetch gets a 503 page with `Retry-After: 5`. A client whose document is cached, or was fetched within the last hour and is among the last 256 documents fetched, signs in as before. A fetch that has not settled after 6 seconds, as when Workers cancel the request that started it, frees its slot, and the sign-ins that share it get that copy or the 503 page instead of a refusal. Concurrent sign-ins of the same client share one fetch. A failed fetch or an invalid document is not cached, as the Client ID Metadata Document draft requires. A document whose body breaks off, as when the 5-second timeout ends a stalled one, now gets the "could not be fetched" page instead of a 500. `createRedmineMcpHandler` now throws a `TypeError` when `allowedOrigins`, `allowedHosts` or `oauth.allowedClientHosts` holds an entry with `*`, as the CLI flags already refused it, since each entry matches one name exactly. An API-key check at Redmine that never settles, as when Workers cancel its request, now holds one of the 4 check slots for at most 9 seconds, so it no longer turns every later API-key sign-in away as busy.
- 7ceaae2: The HTTP handler now bounds the memory and the time that request bodies take while they arrive. Before, a client whose key Redmine accepted, or whose OAuth token was valid, could stop its uploads near the 6.7 MiB limit and hold about 13 MB of live heap with each. Node closed them only at its 300-second request timeout, and Bun and Workers never did. 60 such uploads held 794 MB on Node.

  - The handler reads each body once, as bytes, and passes the parsed message to the MCP SDK, so it holds one copy of a body instead of two. Its buffer holds one to two bytes per byte received, however the client splits the body.
  - Bodies that are still arriving share a budget of 32 MiB for the buffers they are read into, set with the new `maxBodyBytesInFlight` option of `createRedmineMcpHandler`. A buffer doubles as its body grows up to 1 MiB and then grows 1 MiB at a time, so it is never more than 1 MiB ahead of what has arrived, and it ends at the body's exact size when the `Content-Length` is truthful. A body at the limit is charged in full once it passes 6 MiB, and four such bodies can arrive at once. The first 64 KiB of each body are not charged, so small requests never meet the budget. A body that needs room takes it from bodies that have not grown by 128 KiB in 5 seconds, longest stalled first, and those get 408. When the other bodies are all still growing, it gets 503 with `Retry-After: 5`, even partway through its body. Stalled bodies cannot hold the budget, but bodies that keep growing can. In two five-minute tests, one key with 10 bodies growing at 26 KiB/s each made 8 and 11 of another user's 15 uploads of 6.7 MiB get 503.
  - A body must arrive within 300 seconds of when the handler begins reading it, or it gets 408. The new `bodyTimeoutMs` option changes the time. It matches Node's request timeout, so Node servers see no change there, and gives Bun and Workers a bound they did not have.
  - After a 408, 503 or 413 partway through a body, the handler reads and drops the rest for 5 seconds, so a client still sending gets the answer instead of a reset, and then stops reading. The server closes the connection once it has been idle for its own timeout, which took 6 to 12 seconds after the answer on Node and Bun with their default timeouts. On Workers the connection ends with the answer.
  - A `maxBodyBytesInFlight` under about 6.7 MiB lowers the largest body accepted to the budget plus 64 KiB, with 413 beyond it. A budget of 0 answers 413 to any body over 64 KiB. `createRedmineMcpHandler` throws a `RangeError` when either option is not a number, such as `null` or a string.
  - CORS responses now expose `Retry-After` next to `WWW-Authenticate`, so a browser client can read when to send a refused body again.

## 0.3.1

### Patch Changes

- ee5d737: The `attachments_upload` description names every tool that takes its reference in `uploads`, including `news_create`, `news_update` and `wiki_update`, and no longer says Redmine discards an unattached upload. Redmine keeps it until an admin prunes it.
- 0e4dd48: A request with an `X-Redmine-API-Key` header now has its key checked with Redmine (`GET /users/current.json`) before the server reads more than 64 KiB of the body or waits more than a second for it. A key that Redmine refuses gets 401, and a check that Redmine does not answer gets 503, both with a `null` id. Before, any value of the header, even a made-up one, made the server read up to 4 MiB and wait for a stalled body until Node's 300-second request timeout. Smaller requests that arrive at once are unchanged and cost no extra call. `attachments_upload` decodes `content_base64` in a loop that holds one copy of the file, instead of about 30 bytes per byte.
- 36409bd: `attachments_upload` takes its advertised 5 MB over HTTP too. A request whose key Redmine accepted, or whose OAuth token is valid, may now carry about 6.7 MiB, which fits a 5 MB file in base64 and the JSON-RPC envelope around it. Before, the 4 MiB limit stopped base64 files at about 3 MB with a 413. A `content_text` near 5 MB can still exceed the limit once JSON escapes its line breaks, quotes, and control characters, so send such a file as `content_base64`.
- Updated dependencies [ee5d737]
  - @redmine-ts/sdk@0.4.0

## 0.3.0

### Minor Changes

- d14dc40: Over OAuth, two failures inside a request now get an HTTP status that makes clients act, instead of an error result in HTTP 200:

  - When Redmine refuses the credential inside a valid token, because the Redmine application or token was revoked or the API key behind an API-key sign-in was reset, the request answers 401 `invalid_token` with the Bearer challenge. Clients refresh, the refresh fails, and they ask the person to sign in again.
  - When a call needs more than the token's scope and the server's own mode allows it, the request answers 403 `insufficient_scope` and names the scopes the call needs. `raw_request` needs the scope of the method it sends.

  OAuth responses now arrive whole when the call has finished, on 2025-era requests too, so the status can still change. A request in which Redmine may have applied a write keeps its results, so a retry cannot repeat the write. The `X-Redmine-API-Key` header works as before. A Redmine 403, a Redmine 401 for a path outside its API such as `my/page.js`, and a call the server's own mode refuses are still error results. With either credential, the error result for such a 401 now says to end the path in `.json` instead of asking for a new sign-in. The error result for a refused call now names the request's access mode as "the read-only access mode", since a narrower token can set it.

  `createRedmineMcpServer` takes an `observe` option, which gets each request the server sends to Redmine and each call that the access mode refuses.

### Patch Changes

- 0acce2b: Add `--allow-host` for a proxy that passes the client's `Host` through. The flag adds hostnames to the `Host` check on loopback. On another address, such as `0.0.0.0` in a container, it turns the check on against the same list. The server's own JSON-RPC errors, the 401 for a missing key and the 403s for `Origin` and `Host`, now carry the request's `id` instead of `null` when the body is a single request of at most 64 KiB with a declared length. It reads at most that much and waits at most a second for it, so a large or stalled body does not hold up the error. `--allow-origin`, `--allow-host` and `--allow-client` now refuse a value with `*` at startup, because they match names exactly and a wildcard matched only itself.

## 0.2.0

### Minor Changes

- 6824636: Add OAuth over HTTP, so claude.ai, ChatGPT and other OAuth-only clients can connect. With `REDMINE_MCP_PUBLIC_URL`, `REDMINE_MCP_AUTH_SECRET` and a Redmine OAuth application (`REDMINE_OAUTH_CLIENT_ID`, `REDMINE_OAUTH_CLIENT_SECRET`, Redmine 6.1+), the server becomes its own authorization server and signs people in through Redmine. Everything it issues is sealed with the secret, so it needs no database; a grant store, kept in memory by the CLI, makes codes single-use and rotates refresh tokens, and a reused one ends the sign-in. The scopes `redmine:read`, `redmine:write` and `redmine:delete` map to the access modes. `--api-key-login` signs people in with their API key instead, for Redmine without OAuth applications. `X-Redmine-API-Key` keeps working, and without the new settings `--http` is unchanged. `createRedmineMcpHandler` takes `publicUrl`, `oauth` (with a required `fetchClientMetadata` and an optional `store`) and `verifier`; the main entry exports `memoryGrantStore`, and `@redmine-ts/mcp/node` exports `publicFetch`.

## 0.1.1

### Patch Changes

- 2cb3aa0: Add CORS to the HTTP handler. A request from an origin listed in `--allow-origin` (or `allowedOrigins`) now gets a 204 answer to its preflight and `Access-Control-Allow-Origin` on every response, so a browser-based MCP client can call the server. The flag also takes an exact origin such as `https://app.example.com`, next to a hostname.
- e941182: Tool schemas no longer use `type` arrays, so clients that map them onto a dialect with one type per schema, such as Gemini's function declarations, can read them. A nullable value is now an `anyOf` with a `{ "type": "null" }` branch, and each branch carries the constraints of its type. The schemas accept exactly the values they accepted before. The MCP Inspector's `tools/list --strict` reported 587 warnings across 57 tools and now reports none.
- fa9a216: `raw_request` declares `body` and `response` as any JSON value with one type per branch, instead of a schema that names no type. Claude Code sends an argument whose schema names no type as a JSON string (anthropics/claude-code#82652), so an object `body` could reach Redmine as text.
- Updated dependencies [9c54bb6]
  - @redmine-ts/sdk@0.3.0

## 0.1.0

### Minor Changes

- bbfcb0d: First release. An MCP server for the Redmine REST API, run with `npx -y @redmine-ts/mcp` or as the `redmine-mcp` command. It has one typed tool per `@redmine-ts/sdk` operation with explicit annotations, and workflow tools: `issue_context` reads an issue with its readable history, `reference_data` maps names to ids, `issues_transition` changes a status by name, and others upload and download attachments or send a raw request. Access is full by default; `--read-only` and `--no-delete` narrow it, and the SDK refuses a hidden tool before sending. It serves stdio, or Streamable HTTP with `--http`, where each request sends its own key in `X-Redmine-API-Key`. `createRedmineMcpServer` and `createRedmineMcpHandler` embed it, the handler unchanged on Node, Bun and Cloudflare Workers.

### Patch Changes

- Updated dependencies [8a0e64e]
  - @redmine-ts/sdk@0.2.1
