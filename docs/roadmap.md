# Roadmap

This page lists the planned work, the limits of the packages today, and the finished work, so that the project keeps every idea. Each item says why it matters and where the idea comes from. [Architecture](architecture.md) describes the current design.

- **Next** items come first. **Later** items wait for a need or for an upstream release.
- **Limitation** items describe what the packages do not do today. Each links to the page that explains it in full. A limitation is not a plan until an item under Next or Later covers it.
- **Done** items record finished work and link to the decisions behind it.

The MCP items share the background in [MCP server package](#mcp-server-package).

## Overview

| Status                            | Item                                                                                                | Area         | Tracking                                                   |
| --------------------------------- | --------------------------------------------------------------------------------------------------- | ------------ | ---------------------------------------------------------- |
| Next                              | [Read the method list of a metadata document](#read-the-method-list-of-a-metadata-document)         | MCP          |                                                            |
| Next                              | [A stricter `aud`](#a-stricter-aud)                                                                 | MCP          |                                                            |
| Next, partly done                 | [Big single results](#big-single-results)                                                           | MCP          | #168, #190, #195, #258, #259, #260                         |
| Next, partly done                 | [Smaller tool schemas](#smaller-tool-schemas)                                                       | MCP          |                                                            |
| Next                              | [Spec gaps the generator covers](#spec-gaps-the-generator-covers)                                   | SDK, MCP     |                                                            |
| Next, partly done                 | [Curated triage toolset](#curated-triage-toolset)                                                   | Toolkit      |                                                            |
| Next                              | [`gen` CLI for an instance config](#gen-cli-for-an-instance-config)                                 | SDK          |                                                            |
| Next                              | [Follow-ups found while building](#follow-ups-found-while-building)                                 | MCP, SDK     |                                                            |
| Limitation                        | [Revocation in a real client](#revocation-in-a-real-client)                                         | MCP          |                                                            |
| Limitation                        | [Bodies that keep growing](#bodies-that-keep-growing)                                               | MCP          |                                                            |
| Limitation                        | [Per-client revocation](#per-client-revocation)                                                     | MCP          |                                                            |
| Limitation                        | [A list of connected clients](#a-list-of-connected-clients)                                         | MCP          |                                                            |
| Limitation                        | [The CLI forgets used tokens on restart](#the-cli-forgets-used-tokens-on-restart)                   | MCP          |                                                            |
| Limitation                        | [Workers outside CI](#workers-outside-ci)                                                           | MCP          |                                                            |
| Limitation                        | [One model measures agent success](#one-model-measures-agent-success)                               | MCP          |                                                            |
| Later                             | [After OAuth](#after-oauth)                                                                         | MCP          |                                                            |
| Later                             | [A stale key set while the fetch slots are full](#a-stale-key-set-while-the-fetch-slots-are-full)   | MCP          |                                                            |
| Later                             | [Remove Dynamic Client Registration](#remove-dynamic-client-registration)                           | MCP          |                                                            |
| Later, partly done                | [Evals](#evals)                                                                                     | MCP          |                                                            |
| Later                             | [Write allowlists](#write-allowlists)                                                               | MCP          |                                                            |
| Later                             | [Redmine plugin: MCP at the tracker's own address](#redmine-plugin-mcp-at-the-trackers-own-address) | Plugin       |                                                            |
| Later                             | [Webhook verification for Redmine 7.0](#webhook-verification-for-redmine-70)                        | SDK          |                                                            |
| Later                             | [Redmine 7.1](#redmine-71)                                                                          | SDK          |                                                            |
| Later, only on demand             | [Redmine 6.0](#redmine-60)                                                                          | SDK          |                                                            |
| Later                             | [Optional response validation](#optional-response-validation)                                       | SDK          |                                                            |
| Later                             | [`/testing` entrypoint](#testing-entrypoint)                                                        | SDK          |                                                            |
| Later                             | [Effect entrypoint](#effect-entrypoint)                                                             | Effect       |                                                            |
| Later                             | [Spec-diff bot](#spec-diff-bot)                                                                     | Tooling      |                                                            |
| Done, exclusion and patterns open | [Read-only mode and tool hints](#read-only-mode-and-tool-hints)                                     | SDK, MCP     |                                                            |
| Done                              | [Phase 2: generated tools](#phase-2-generated-tools)                                                | MCP          |                                                            |
| Done                              | [Phase 3: workflow tools](#phase-3-workflow-tools)                                                  | MCP          |                                                            |
| Done                              | [Phase 4: Streamable HTTP](#phase-4-streamable-http)                                                | MCP          |                                                            |
| Done                              | [Phase 5: public package](#phase-5-public-package)                                                  | MCP          |                                                            |
| Done                              | [Docker image and MCP Registry listing](#docker-image-and-mcp-registry-listing)                     | MCP          | #193                                                       |
| Done                              | [CORS](#cors)                                                                                       | MCP          |                                                            |
| Done                              | [Portable schemas](#portable-schemas)                                                               | MCP          |                                                            |
| Done                              | [OAuth](#oauth)                                                                                     | MCP          |                                                            |
| Done                              | [OAuth walkthrough](#oauth-walkthrough)                                                             | MCP          |                                                            |
| Done                              | [Plugin recipes](#plugin-recipes)                                                                   | MCP          |                                                            |
| Done                              | [Real clients](#real-clients)                                                                       | MCP          |                                                            |
| Done                              | [private_key_jwt](#private_key_jwt)                                                                 | MCP          | #46                                                        |
| Done                              | [Metadata fetches](#metadata-fetches)                                                               | MCP          |                                                            |
| Done                              | [401 and 403 inside a request](#401-and-403-inside-a-request)                                       | MCP          |                                                            |
| Done                              | [Loose `where`](#loose-where)                                                                       | MCP          | #56                                                        |
| Done                              | [People by name](#people-by-name)                                                                   | MCP          | #58                                                        |
| Done                              | [Admin tools by key](#admin-tools-by-key)                                                           | MCP          | #93                                                        |
| Done                              | [Short issue items](#short-issue-items)                                                             | MCP          | #57                                                        |
| Done                              | [Result budget](#result-budget)                                                                     | MCP          | #52                                                        |
| Done                              | [After phase 4](#after-phase-4)                                                                     | MCP          |                                                            |
| Done                              | [Unauthenticated body reads](#unauthenticated-body-reads)                                           | MCP          |                                                            |
| Done                              | [Authenticated stalls](#authenticated-stalls)                                                       | MCP          |                                                            |
| Done in MCP                       | [Journal details as a readable diff](#journal-details-as-a-readable-diff)                           | MCP          |                                                            |
| Done                              | [Inline uploads in create and update](#inline-uploads-in-create-and-update)                         | SDK          |                                                            |
| Done                              | [Redirects decided by the client](#redirects-decided-by-the-client)                                 | SDK, MCP     | #180                                                       |
| Done                              | [Event URLs without credentials](#event-urls-without-credentials)                                   | SDK          |                                                            |
| Done                              | [Spec fixes upstream](#spec-fixes-upstream)                                                         | SDK          | #65, d-yoshi/redmine-openapi#9, d-yoshi/redmine-openapi#14 |
| Done                              | [Text formatting as config](#text-formatting-as-config)                                             | Toolkit, MCP |                                                            |
| Done                              | [Upload files from local directories](#upload-files-from-local-directories)                         | Toolkit, MCP | #139                                                       |
| Done                              | [Upload files over HTTP with a link](#upload-files-over-http-with-a-link)                           | Toolkit, MCP | #246                                                       |
| Done                              | [Typed RedmineUP Checklists](#typed-redmineup-checklists)                                           | Toolkit, MCP |                                                            |
| Done                              | [Report the files a write attached](#report-the-files-a-write-attached)                             | Toolkit, MCP | #167                                                       |
| Done                              | [Key hiding in `observe` and bearer sources](#key-hiding-in-observe-and-bearer-sources)             | Toolkit, MCP | #204                                                       |
| Done                              | [Refuse a write over unseen journals](#refuse-a-write-over-unseen-journals)                         | SDK, Toolkit | #271                                                       |

## Next

### Read the method list of a metadata document

OpenAI calls the single `token_endpoint_auth_method` field transitional, after MCP SEP-3149. Today the server treats a document without that field as a public client. So if ChatGPT's document drops the field, ChatGPT's assertion would get a 401. The fix is to read the document's list of methods when the single field is missing.

### A stricter `aud`

ChatGPT sends the token endpoint as `aud`, so the check keeps accepting it, as RFC 7523 allows. Today an array that also names another audience passes. draft-ietf-oauth-rfc7523bis asks for one value. The plan is to refuse an array that names anything besides the issuer or the token endpoint.

### Big single results

The [result budget](#result-budget) trims list pages, `issues_get` journals, and `raw_request` responses.

Done: long text in one record comes back in ranges that fit the budget (#190). The wiki page tools cut the page text, and `issues_get` the description and the notes it keeps. Each range field carries `remaining`, the `uri` of the whole text and its `hash`, and comes with a resource link to the whole text. `text_read` pages any of them, and reads one journal as Markdown or a text attachment by URI. `issues_get` and the wiki page tools return the first range and take no offset of their own, so the rest always comes from `text_read`. `attachments_download` returns a text attachment up to 5 MiB the same way, as `text` and `text_range`, so a large log can be read without a files directory. A contract test reads a wiki page of about 200 KB, a description of about 120,000 characters, a note of about 80,000 and a log attachment of about 400 KB to their ends through `text_read` on Redmine 6.1 and 7.0, with every result within 32,000 bytes. [Read long text in ranges](mcp/tools.md#read-long-text-in-ranges) describes the ranges, `text_read` and the resource templates.

Done: `raw_request` returns a response over the budget as a range of its compact JSON, with `response_range` in place of `truncated` and `bytes`, and pages a `GET` response with `response_offset` and `response_hash` (#258). Its `uri` is `null`, because no resource holds an API response, so the rest comes from `raw_request` itself. A write is never sent twice, so the rest of a write response cannot be read. A contract test pages an `issues.json` response of about 180 KB to its end on Redmine 6.1, 7.0 and 7.0 under a subpath, with every result within 32,000 bytes. [Page a response with `raw_request`](mcp/tools.md#page-a-response-with-raw_request) describes it.

Done: `issue_context` returns a long description or long notes as an overview with a range, so one `text_read` from `next_offset` returns the rest (#260). It takes no `full` and no `notes_offset`, and puts no marker in the text. A diff that leaves anything out comes with `journal_uri`, the journal as Markdown with every diff whole, in `issue_context` and in `issues_get`. The `redmine://issues/{id}` resource ends a cut text with a line that names the `text_read` call for the rest. When the result does not fit even with the description cut, `issue_context` still cuts the description, because that makes the result smaller. [Get text that was cut](mcp/workflow-tools.md#get-text-that-was-cut) describes it.

Done: the overview takes an eighth of the result budget in bytes, in place of a fixed 4000 characters (#270). At the default budget, it takes 4,000 bytes. A Cyrillic note and a Latin note get overviews of the same bytes. The `redmine://issues/{id}` resource takes the same share. The overview ends at a line break in its second half, and never inside a character. At the smallest budget of 1,000 bytes, `issue_context` keeps older journals beside the 125-byte overview of a long note. The fixed 4000 characters left the long note alone on that page.

Done: `text_read` takes `from_end: true`. It returns the last part of a text that fits the budget, from a line start. So one call shows the error at the end of a log. It takes no `offset`. On Redmine 6.1, 7.0 and 7.0 under a subpath, a contract test reads the end of a 400 KB log within 32,000 bytes. [Page a text with `text_read`](mcp/tools.md#page-a-text-with-text_read) describes it.

Done: `issues_get`, `issue_context` and the wiki page tools put `<field>_hash` beside a description, notes or a wiki page text that comes whole. It holds the `hash` the text's range would carry. So an agent knows the version of every text these tools return without a `text_read` first. The result budget counts the hashes. `issues_list`, `issues_create` and the `redmine://issues/{id}` resource carry no hash. [Read long text in ranges](mcp/tools.md#read-long-text-in-ranges) describes it.

Done: `text_edit` changes part of a description, a journal's notes or a wiki page by old and new text, so an agent sends only what changes (#195). It takes the `hash` of its read and refuses a stale write with `text_changed`. Each edit's `old` must occur exactly `count` times, and the edits apply all or none. A wiki page has no race window, because Redmine checks `version` in the write. A description has one, and `text_edit` reports a change it replaced as `overwrote`. A journal's notes have one that nothing reports. A contract test on Redmine 6.1, 7.0 and 7.0 under a subpath covers the three texts, CRLF, each refusal, a wiki 409, `overwrote`, and an edit of a description that holds the server's own key. [Edit a long text with `text_edit`](mcp/workflow-tools.md#edit-a-long-text-with-text_edit) describes it.

Done: `issues_get` returns a long or multi-line description change, and a multi-line custom field change, as the line diff that `issue_context` shows, in place of the old and new text (#253). A contract test on Redmine 6.1 and 7.0 edits a description of about 6,000 characters eight times, and the journals shrink from 127,809 bytes to 6,370. [Result size](mcp/tools.md#result-size) describes the diff.

Open, from #168: `issues_get` still returns children, relations, changesets, attachments and watchers whole, so an issue with about 1,000 changesets can pass the budget. `projects_get`, `users_get`, `groups_get` and `news_get` return their includes whole, and stay that way until a real record needs a change.

### Smaller tool schemas

Output schemas take the largest share of `tools/list`, then input schemas, then descriptions. [Listing size](mcp/tools.md#listing-size) gives the bytes for each access mode and for some groups. A client that loads every tool pays that cost in every session.

Done: `REDMINE_MCP_TOOLS` lists only the groups and tools a deployment names (#194). [Choose tools by group](mcp/tools.md#choose-tools-by-group) describes the setting.

Open: a default profile with the workflow tools and the REST tools that agents use most, chosen from real sessions. The evals below would then check that tool choice does not get worse.

Open: room in the input schema of `issues_list`. It is a few dozen bytes under 5,000, where `filter-table.test.ts` fails because Codex drops the descriptions of a larger schema. A spec revision that lengthens a filter description will need a shorter overlay text or a smaller filter table.

### Spec gaps the generator covers

The SDK vendors the spec tags `6.1.7-r3` and `7.0.4-r5`. Where those specs are wrong or silent, the generator covers the gap. Each entry below should go once upstream fixes it.

- **Stable operations.** The tag descriptions no longer mark operations as stable. `overlay.stableTags` keeps the list from `7.0.1-r1`.
- **`updateJournal` on older releases.** Both specs say that a journal left with empty notes is kept, which is true only from 6.1.4 and 7.0.1. `overlay.descriptions` gives text that holds for every patch release.
- **`updateMembership` with an empty `role_ids`.** Both specs moved the warning that Redmine answers 422 and still deletes the membership from the operation to `membership.role_ids`, where an MCP tool description does not show it. `overlay.descriptions` puts it back on the operation, and a contract test shows it on 6.1 and 7.0.
- **Filter syntax in prose.** Both specs describe the nine relation filters, `project_id` on issues and time entries, `issue.parent_id`, and `is_member_of_group` on users without an `Operators:` line. `overlay.filterSyntax` gives the syntax, so those filters stay under `where`. The generator refuses any other query parameter that names operators without an `Operators:` line, unless `overlay.plainParams` says why it takes a plain value, as `name` and `group_id` on users do. The specs also describe `project_id` as one project with no operator, while `where.project_id` takes several ids, `{not}`, `mine`, and `bookmarks` through the long filter form.
- **Sentences true only of raw Redmine.** Both specs say that a `desc` `comments_sorting` preference reverses journals, changesets and news comments, that Redmine ignores other filters next to `query_id`, that the issue list drops its open-issues default once a request sends `f[]`, and that search sends `total_count: null` when the query has no usable tokens. This client keeps those lists oldest first unless `normalize: false`, refuses other filters next to `query_id`, adds the open status to the long filter form, and returns `total_count: 0`. `overlay.sentences` replaces the sentences on sorting, the issue list and search. `overlay.queryIdOpening` replaces the `query_id` description, which speaks of the URL, and the generator adds what each operation lets through, so `users.list` and `projects.list` say that `where` must be empty. `overlay.queryIdIgnores` adds `from` and `to` on time entries, which Redmine ignores next to `query_id` and the client refuses there. The specs from `6.1.7-r2` and `7.0.4-r4` on say so on `from` and `to`, but the overlay also drives that refusal, so it stays. The specs from `6.1.7-r3` and `7.0.4-r5` on say that Redmine ignores `project.status` when the `project_id` query parameter selects a project without subprojects, and `overlay.sentences` says it of one `where.project_id`. The generator also writes `List of` where the spec opens an `include` description with `Comma-separated list of`, because the input is an array.
- **Timestamps in user and project filters.** The specs document UTC timestamps only for the issue filters `created_on`, `updated_on` and `closed_on`. `TIMESTAMPS` in `packages/sdk/generator/filters.ts` names `created_on`, `updated_on` and `last_login_on` for the user and project lists too.

### Curated triage toolset

About a hundred generated tools are too much context for an agent. A small set covers triage: `issue_context`, `search_issues`, `find_similar`, `propose_update` (a dry run that shows the diff and checks the status transition), `apply_update`, `add_note`, `link_issues`, and `log_time`. Inputs and outputs would use names instead of ids, because models handle "In Progress" reliably and `status_id: 7` poorly. Name-to-id resolution would live in the toolkit over cached lookups, not in the SDK. The toolkit would return plain tool descriptors (name, description, input schema, annotations, and handler), so an MCP server, the Vercel AI SDK, or a custom agent can register them. The adapter for each framework would be a thin entrypoint with an optional peer dependency. The toolkit's write policy would have project, tracker, and field allowlists, a cap on writes per run, an approval hook that asks a person before a write, and an audit hook. Source: "Tradeoffs accepted" in `docs/architecture.md`.

Done in `@redmine-ts/toolkit`: `issue_context`, name-to-id lookups in `reference_data`, `people_find` for logins by name, and status changes by name in `issues_transition`. `createRedmineTools` returns the tool definitions with a `call` function and no MCP, and the MCP server lists and calls its tools through them. A definition carries `alwaysLoad` and `maxResultChars` instead of the `_meta` keys of one MCP client, and the MCP server maps them to those keys. `issues_transition` uses the SDK's `rm.issues.transition`, which reads the issue's allowed statuses and refuses a transition outside them before it sends the update. An MCP server keeps the lists behind these lookups for 5 minutes. Over stdio, and in a server from `createRedmineMcpServer`, calls share them. Over HTTP, the handler builds an MCP server for each request, so calls share nothing. `issues_propose_update` takes an issue update by names and returns the diff, the people it picked, and the refusals, and writes nothing. `issues_apply_update` writes such an update when every name resolves, and refuses it otherwise with nothing written. `issues_propose_update` runs `resolveIssueUpdate` from `@redmine-ts/toolkit/workflows`, and `issues_apply_update` runs `applyIssueUpdate` from the same entry, which also writes the update, reads it back, and finds the journal of the notes. That moves the added-journal check of [#200](https://github.com/moddi3/redmine-ts/issues/200) step 4 into the entry. `people_find`, `reference_data`, and the status change by name are still tools only. Open: `search_issues`, `find_similar`, and separate `add_note`, `link_issues`, and `log_time` tools. Today those jobs go through the generated, id-based `issues_update`, `relations_create`, and `time_entries_create`. Also open: the thin adapter for each framework, and the write policy that [Write allowlists](#write-allowlists) describes.

### `gen` CLI for an instance config

The planned command reads an instance with an admin key and writes a config with literal types. The config maps custom field names to `cf_<id>`, with their formats and possible values. It also lists the instance's statuses, trackers, and priorities. With that config, filters can read `cf.severity` instead of `cf_12`. Only admins can see custom field definitions, so the CLI also accepts a hand-written config of the same shape.

### Follow-ups found while building

Expose filter value words, such as `open`, in the SDK catalog, so that the server does not infer them. Resolve the SDK for tests with tsdown's dev exports instead of tsconfig paths. Shorten the longest tool descriptions. Phase 3 found two SDK bugs. `assigned_to_id: null` did not unassign, and an id list matched only its first id. `@redmine-ts/sdk` fixes both, with `overlay.clearAsEmpty` and `overlay.commaLists`. The `raw_request` description in `packages/toolkit/src/tools/raw-request.ts` and the `RawRequest` comment in `packages/sdk/src/redmine.ts` name `agile_boards.json` as an example path, which RedmineUP's help pages do not document. Replacing it changes a tool description, so it needs a rerun of the listing-size measurements.

## Known limitations

### Per-client revocation

The OAuth server keeps no list of the tokens it issued. So it has no revocation endpoint, and it cannot end one client's sign-in. Revoking the application in Redmine ends every MCP client of that person. Resetting an API key ends every use of that key, and changing the secret signs everyone out. [Sign out and revoke](mcp/authentication.md#sign-out-and-revoke) has the details. [After OAuth](#after-oauth) lists a revocation endpoint and per-client revocation.

### A list of connected clients

Neither the person who signed in nor an admin can see which MCP clients hold tokens. Such a list needs a durable record of every sign-in, and the sealed, stateless design avoids that record. A shared grant store does not provide the list, because a store keeps only markers of used tokens and ended sign-ins. Such a list is not planned.

### The CLI forgets used tokens on restart

The CLI keeps its grant store in memory. So after a restart, the CLI no longer knows which codes and refresh tokens were used and which sign-ins ended. [Grant store](mcp/authentication.md#grant-store) explains the effect. An embedded server can pass a shared store. The CLI has no option for one, and none is planned.

### Workers outside CI

`createRedmineMcpHandler` was checked by hand in workerd. CI runs it only on Node and Bun. [After OAuth](#after-oauth) lists a Workers run in CI.

### One model measures agent success

The MCP server lists a tool for every operation, and the tests check each tool against real Redmine servers. [Agent evals](evals.md) measure how often a model finishes 10 everyday tasks. The gate runs Claude Haiku 5.5 in Claude Code against Redmine 7.0, so it says little about other models, other clients, or 6.1. [Evals](#evals) lists what is still open.

### Revocation in a real client

Both clients refreshed their tokens after a forced 401. Nobody has yet revoked a sign-in in Redmine while a client was connected. That check would show whether claude.ai and ChatGPT start a new sign-in when the refresh fails, and how ChatGPT handles a plain 403.

### Bodies that keep growing

The body budget does not tell users apart. A body counts as stalled below 25.6 KiB/s. About 10 bodies that grow at 26 KiB/s each, a little above that rate, hold the budget from one key at 2.1 Mbit/s. Meanwhile, other users' bodies over 64 KiB get 503. In two five-minute tests, 8 and 11 of 15 uploads of 6.7 MiB got 503. A proxy's per-client connection cap, such as nginx's `limit_conn`, bounds that effect today. A per-credential share of the budget would bound it inside the server.

## Later

### After OAuth

This item collects the work that waits until after OAuth:

- Per-tool scope step-up, instead of hiding the tools that a token's scope does not allow.
- A revocation endpoint and per-client revocation.
- Client ID Metadata Document URLs with a port, which the draft allows and the server refuses.
- A Workers run in CI.
- Redmine plugin permissions in the requested scopes.

### A stale key set while the fetch slots are full

A signed-in user can name 4 slow key set URLs and take every key set fetch slot. While the slots are full, a key set fetched within the last hour still serves a token request whose assertion names a `kid` in that set. Another client with keys gets 503 when the server has not fetched its set within the hour, or when its new key is not in that set. `--allow-client` closes this gap, because only documents on the listed hosts choose the key set URLs.

### Remove Dynamic Client Registration

The 2026-07-28 MCP specification deprecates Dynamic Client Registration and names Client ID Metadata Documents as its replacement. The server still accepts registrations at `/mcp/oauth/register` and still advertises `registration_endpoint`, because a client without a metadata document has no other way to sign in. Remove registration when both of these hold:

- The specification removes it. Its [deprecated features](https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/docs/specification/2026-07-28/deprecated.mdx) table puts the earliest removal at the first revision released on or after 2027-07-28.
- The clients that people use with this server support metadata documents. Check the Grok Build desktop app and Gemini CLI first.

### Evals

The runner exists. `packages/evals` is a private TypeScript package without a framework. It runs 10 tasks in a hermetic Claude Code with Claude Haiku 5.5, or in a hermetic OpenCode, grades Redmine's final state, counts false successes and unrequested writes, and compares builds of the server as arms. [Agent evals](evals.md) describes the method. [Its first gate](evals.md#result-issue-updates-by-name) compared main with the update-by-name tools at low and medium effort. Still open:

- About 24 tasks instead of 10, with forbidden calls graded as well as state.
- Medium effort on every task. The first gate ran only the name tasks at medium.
- More models than Claude Haiku 5.5.
- Runs against Redmine 6.1.
- The experiment that compares filtering with the table in `where` against filtering with the schema for each filter (see [loose `where`](#loose-where)).

### Write allowlists

This item covers prompts and project, tracker, and field allowlists for writes.

### Redmine plugin: MCP at the tracker's own address

An organization may want MCP at `https://redmine.company.com/mcp` instead of on a second host. A reverse-proxy rule in front of the standalone server already gives the organization that address. So the first step is a deployment recipe, not a plugin. The recipe covers nginx, Caddy, Apache, a Docker Compose sidecar, and Redmine under a subpath. To support the recipe, the OAuth work mounts every endpoint under the MCP endpoint's path and takes a public URL separate from `REDMINE_URL`. It also serves its metadata at each discovery path that a client may try, and it never reads Redmine's `_redmine_session` cookie. The standalone server stays the supported product, because hosted Redmine services install third-party plugins only on top plans or on request. [Serve on Redmine's origin](mcp/http-and-oauth.md#serve-on-redmines-origin) already has the Caddy and nginx recipes and the subpath case. The Apache and Compose sidecar recipes are still open.

A plugin would have to do better than that recipe, and the obvious designs do not yet. At least 12 Ruby plugins and 3 AI suites already serve MCP from inside Redmine. The closest, `joaoperfig/redmine_mcp_plugin`, has OAuth, dynamic registration, and 16 hand-written tools. So a native Ruby tool layer would copy our tools into a crowded niche. Redmine 6.1 and 7.0 pin Doorkeeper 5.8. On that version, a plugin that makes Redmine the authorization server would have to rebuild in Ruby what Doorkeeper 6 adds: the metadata, `resource` audiences, `iss`, and Client ID Metadata Documents. Such a plugin would not fix Redmine's #44271 either. Inside Redmine's `Issue` model, issue edits ignore token scopes, so the access modes stay the write guard.

Revisit when Redmine adopts Doorkeeper 6, when Redmine core builds its own MCP server (feature #42689 is open), or when a real deployment can install a plugin but cannot add a proxy rule. The plugin would then be a thin Rack proxy in front of the standalone server, not a second tool layer. It would authenticate in process, with Redmine as the authorization server.

### Webhook verification for Redmine 7.0

Redmine 7.0 sends outgoing webhooks for issues, wiki pages, time entries, news, and versions. Each request carries `X-Redmine-Signature-256`, which is `sha256=` followed by the HMAC-SHA256 of the body. A `/webhooks` entrypoint would verify the signature with WebCrypto and a constant-time compare, with no dependencies. It would reuse the REST types for payloads. Redmine 6.x has no webhooks, so the same event interface would run over polling by `updated_on`. Check the final event list against the 7.0 release before you build the entrypoint. From `7.0.4-r3`, the spec describes the payloads under `webhooks`, with `webhook_event` and one schema per event. The generator drops them today, so the SDK exports no webhook types.

### Redmine 7.1

Add 7.1 when d-yoshi/redmine-openapi tags a 7.1 spec. The weekly `spec-watch` job opens an issue when that happens. 7.1 adds a Documents API. From 7.1 on, Redmine also ignores the `content_type` that a client sends with an upload. So the `content_type` input of `attachments.upload` needs a note or a version guard. [Add a Redmine version](../CONTRIBUTING.md#add-a-redmine-version) lists the steps.

### Redmine 6.0

Add 6.0 only if real instances need it. 6.0 is legacy stable. The spec's tags cover 5.0.x, 6.1, and 7.0, with no 6.0 tag. So someone would have to derive a 6.0 spec and verify it by hand. Source: "Open questions" in `docs/architecture.md`.

### Optional response validation

The SDK does not validate responses today. It checks only that the answer to a `GET` of one record holds an object under the root key (#278). An opt-in hook that accepts any [Standard Schema](https://standardschema.dev) validator would let users plug in Zod 4 or a similar library without a dependency in the package. A dev mode could also log responses that differ from the spec's JSON Schema. Source: "Open questions" in `docs/architecture.md`.

### `/testing` entrypoint

The entrypoint would offer a fake transport and fixtures recorded from the Docker Redmine servers, so users can test code built on the SDK without a server. Today users write their own fake `fetch`, as [Bring your own fetch](sdk/configuration.md#bring-your-own-fetch) shows.

### Effect entrypoint

`@redmine-ts/effect` would be a separate package for applications built on [Effect](https://effect.website). It would keep `effect` out of the SDK's dependencies and build on the same registry and engine, so both clients cover the same operations. The plan:

- **Service.** A `Layer` built from the usual config provides the client as a service.
- **Return types.** Every method returns an `Effect` whose error channel is a tagged union with one tag per `RedmineError` kind, so `Effect.catchTag("validation", ...)` works.
- **Listings.** A listing becomes a `Stream`.
- **Cancellation.** Effect interruption maps to the engine's `AbortSignal`, so cancelling stops the request.
- **Retries.** Effect `Schedule` replaces the SDK's built-in retry policy.
- **Response decoding.** Decoding can use Effect Schema. Effect Schema implements Standard Schema, so it also covers the Standard Schema hook above.

### Spec-diff bot

When a new spec tag appears, a bot would run oasdiff between the vendored spec and the new tag. It would regenerate `src/generated/` and open a pull request with the drift report. The weekly `spec-watch` job, which opens a tracking issue, is the first step.

## Done

### Read-only mode and tool hints

An agent or a script that must not write needs a guarantee, not a convention. The work has two halves, the SDK and the MCP server. Both use the operation registry, which already classifies each operation as `read`, `idempotent`, or `write`:

- **The SDK runtime is done.** `createRedmine({ access: "read-only" })` refuses every method but `GET`. `"no-delete"` refuses `DELETE` and the updates that make Redmine delete records, `_destroy` in nested attributes included. The client refuses before it sends anything, with the error kind `access_denied`. The refusal covers generated methods, extras, listings, and `rm.request`.
- **The SDK types are done.** A literal `access` narrows the client type. A read-only client has only the methods that send `GET`: reads, listings, `attachments.download`, and `attachments.thumbnail`. Its `rm.request` takes only `GET`. A no-delete client has no `DELETE` method. So a write on a read-only client fails to compile. That compile-time check also guards scripts and dashboards that hold a key with write access. An `access` value read from config keeps the full client type, and the runtime refusal still applies.
- **The MCP part is done in `@redmine-ts/mcp`.** Every tool carries explicit annotations. Its HTTP method sets `readOnlyHint` and `destructiveHint`: reads are `readOnlyHint`, and updates and deletes are `destructiveHint`. The SDK catalog's `safety` sets `idempotentHint`, so reads and deletes are `idempotentHint`, and creates and updates are not. Redmine adds a journal each time it receives an update with notes. `openWorldHint` is false. Clients act on these hints. ChatGPT developer mode treats a tool without `readOnlyHint` as a write tool, and Codex CLI runs read-only tools concurrently. `--read-only` lists only read tools, and `--no-delete` hides deletes. `REDMINE_MCP_TOOLS` chooses the listed tools by group or by name (#215). Excluding tools and matching names by pattern are still open.
- **One order and one check are done.** The SDK exports the modes least strict first as `ACCESS_MODES`, and `isAtLeastAsStrict` compares two. The toolkit's tiers and the MCP server's OAuth scopes take their order from these exports. Before a tool runs, the toolkit refuses one whose tier the mode does not allow, with the `access_denied` the SDK throws. So a tool that the mode hides reads nothing first, and the workflow tools no longer check the mode themselves.

Source: onozaty/redmine-mcp-server. The onozaty/redmine-mcp-server project marks tools with `readOnlyHint` and filters them with regex patterns. The server gives full access by default, and options narrow it.

### Phase 2: generated tools

Phase 2 added one generated tool per SDK operation, 86 in all, named `<namespace>_<verb>`. Each tool has the catalog's input and output schemas and explicit annotations. Updates count as destructive, as the spec defines the term. The phase also added agent-oriented descriptions, rewritten filter descriptions, paged list results with a concise default, actionable error results, version and access filtering, and stdio. The server checks every structured result against its tool's output schema before it returns the result. So a mismatch names the tool instead of failing in the client.

### Phase 3: workflow tools

Phase 3 added hand-written workflow tools that run on the same tool path as the generated ones, and one resource:

- `issue_context` returns the issue, allowed statuses, relations read from the issue, subtasks with status, attachments, watchers, and journals as readable changes with names.
- `reference_data` maps names to ids and caches globals for 5 minutes per server.
- `issues_transition` sets a status by id or name. A refusal lists the allowed statuses by id and name.
- `attachments_upload` takes text, base64, or a path in `REDMINE_MCP_FILES_DIR`, capped at 5 MiB a file.
- `attachments_download` returns small images as image content, text up to 5 MiB as text in ranges, and thumbnails.
- `attachments_save` exists only with a files directory.
- `raw_request` appears in every mode, and its hints and description depend on the mode.
- The `redmine://issues/{id}` resource returns the issue as Markdown.

### Phase 4: Streamable HTTP

Phase 4 added Streamable HTTP. By default, `redmine-mcp --http` serves `/mcp` on `127.0.0.1:3737`. `createRedmineMcpHandler` is the same server as a web-standard handler for Bun and Workers. Each request brings its user's key in `X-Redmine-API-Key`, and every key works against the one `REDMINE_URL`. The access modes apply as they do over stdio. The server serves 2025-era clients statelessly next to 2026-07-28 ones. It checks Origin, and on loopback also Host, with the MCP SDK's helpers.

### Phase 5: public package

The package is public, with the `redmine-mcp` command and the Node-only `@redmine-ts/mcp/node` entry. Its first release is 0.1.0. npm/cli#9969 blocked trusted publishing for the SDK through 0.3.0, so we published those SDK releases locally. CI published `@redmine-ts/mcp@0.2.0` and `@redmine-ts/sdk@0.3.1` with provenance (`docs/releasing.md`).

### Docker image and MCP Registry listing

Each release of `@redmine-ts/mcp` publishes the image `ghcr.io/moddi3/redmine-ts` and the registry entry `io.github.moddi3/redmine-ts` from `.github/workflows/release.yml`. The image installs the release from npm and runs the HTTP server, and `packages/mcp/examples/compose.yaml` starts it. The registry entry lists the npm package and the image, both over stdio. The README has install links for VS Code and Grok Build, formerly Cursor. [Run the server in Docker](mcp/docker.md) is the guide, and [Releasing](releasing.md#how-a-release-happens) describes the jobs. Other Redmine MCP servers' users asked for an image and for `NODE_EXTRA_CA_CERTS` (runekaagaard/mcp-redmine#45, runekaagaard/mcp-redmine#37, and jztan/redmine-mcp-server#141).

### CORS

`--allow-origin` and `allowedOrigins` take a hostname or an exact origin. An allowed origin gets a 204 preflight and CORS headers on every response, so browser-based MCP clients can call the handler directly.

### Portable schemas

Tool schemas have one `type` per schema, with `anyOf` and a `null` branch for nullable values. So single-type dialects, such as Gemini's function declarations, can read them. With `--strict`, the MCP Inspector went from 587 warnings across 57 tools to none. CI fails on any finding.

### OAuth

With `REDMINE_MCP_AUTH_SECRET` (or `oauth`), the server is its own OAuth authorization server for MCP clients. It signs people in through Redmine's OAuth, which needs Redmine 6.1 or later and one confidential application. So claude.ai and ChatGPT can connect. The server seals codes, tokens, states, and registrations with AES-GCM under HKDF keys bound to their purpose, so it needs no database. An optional grant store makes codes, states, and consent pages single-use across instances. The CLI uses `memoryGrantStore()`, and Workers use a Durable Object. The store also rotates refresh tokens, and it ends a sign-in when that sign-in's code or refresh token is presented again. Without a store, those guarantees hold per process, and an API-key sign-in ends 30 days after consent. The server supports Client ID Metadata Documents, stateless Dynamic Client Registration, PKCE S256, RFC 8707 audiences, and RFC 9207 `iss`. It has its own consent page and the scopes `redmine:read`, `redmine:write`, and `redmine:delete`, which map to the access modes. `--allow-client <hostname>` admits only clients whose metadata document or redirect URIs are on listed hosts. `--api-key-login` is the opt-in fallback for a Redmine without OAuth applications. Every path derives from `REDMINE_MCP_PUBLIC_URL`, so a same-origin proxy forwards the endpoint's path and three well-known paths. A `verifier` option accepts tokens from another authorization server. The server runs on Node and on Workers. The Workers case was checked locally in workerd.

### OAuth walkthrough

[What a sign-in looks like](mcp/http-and-oauth.md#what-a-sign-in-looks-like) shows MCP Inspector signing in to the Docker Redmine 7.0, as an animation and six screenshots in `packages/mcp/docs/oauth/`. `scripts/oauth-walkthrough/record.sh` records them again. The script keeps the Inspector's state in a temporary directory. It tells the browser over CDP to bypass CSP, because the consent page's CSP blocks the recorder's pointer overlay.

### Plugin recipes

[Call Redmine plugins with `raw_request`](mcp/plugins.md) gives endpoints, a sample call, and pitfalls for additional_tags, DMSF, and RedmineUP Agile, Checklists, and Helpdesk. On 2026-12-18, the additional_tags and DMSF recipes ran through `raw_request` against throwaway Redmine 7.0.4 and 6.1.7 servers. The runs found DMSF routes that delete on a `POST`, which `no-delete` sends. The same day, the Checklists requests ran against Checklists Light 4.1.0 on Redmine 6.1.7 and 7.0.4. They found that an item deleted through `_destroy` in `checklists_attributes` leaves no trace in the issue's history, which `no-delete` now refuses. The Agile and Helpdesk recipes follow the vendor's help pages, because RedmineUP's free editions come only by email and Helpdesk is PRO only.

### Real clients

On 2026-10-26, claude.ai and ChatGPT each connected through a cloudflared tunnel in front of the Docker Redmine 7.0. Each client signed in, ran tool calls, and refreshed its tokens after a 401 `invalid_token` that a test proxy forced. claude.ai names its metadata document, `https://claude.ai/oauth/mcp-oauth-client-metadata`, and stays a public client. ChatGPT names `https://chatgpt.com/oauth/client.json` and authenticates with `private_key_jwt`. Its JWT uses RS256 with a `kid`, sets `aud` to the token endpoint, lives 60 seconds, and carries a new `jti` on the refresh. Before the server supported `private_key_jwt`, ChatGPT never registered while the server advertised metadata documents. When a proxy hid `client_id_metadata_document_supported`, ChatGPT registered through Dynamic Client Registration and worked.

### private_key_jwt

The built-in authorization server admits a Client ID Metadata Document that declares `private_key_jwt`, with its keys in exactly one of `jwks` and `jwks_uri`. The authorize endpoint seals the method into the code and every refresh token of the sign-in. The token endpoint then requires an RFC 7523 client assertion, which `jose` verifies against the client's current document. The assertion must use RS256, PS256, or ES256, and it must name the `client_id` in `iss` and `sub`. Its `aud` must name the issuer or the token endpoint. It must expire within an hour and carry a `jti` that the grant store spends once. The server fetches key sets the way it fetches documents, and it keeps each set for 5 minutes. For an unknown `kid`, it fetches the set again at most once a minute. At most 4 key set fetches run at once. Public clients keep their token path, and registration stays public-only.

### Metadata fetches

One process or Worker isolate fetches at most 8 Client ID Metadata Documents at once. A sign-in beyond that limit gets a 503 page with `Retry-After: 5`. Concurrent sign-ins of one client share a fetch. A fetch that has not settled after 6 seconds frees its slot. That happens, for example, when Workers cancel the request that started the fetch. The sign-ins that wait on that fetch then get the copy fetched within the last hour, or the 503 page. As the draft requires, the server does not cache failed fetches or invalid documents. Each API-key check slot is a 9-second lease, so a cancelled check cannot hold a slot. `createRedmineMcpHandler` refuses a `*` in `allowedOrigins`, `allowedHosts`, and `oauth.allowedClientHosts`, as the CLI flags do.

### 401 and 403 inside a request

On OAuth requests, the server maps two refusals to HTTP statuses. If Redmine refuses a credential on an API path (`.json` or `.xml`) during the request, the response is HTTP 401 `invalid_token` with the Bearer challenge. If a call goes beyond the token's scope but the server's own mode allows it, the response is 403 `insufficient_scope`, which names the scopes that the call needs. Both rules hold on 2025-era and 2026-07-28 requests. To decide the status, the server holds each OAuth response until the call ends. It keeps a 200 when Redmine may have applied a write during the request, so a retry cannot repeat the write. It passes a 2026-07-28 `subscriptions/listen` stream on without holding it. A Redmine 401 on a non-API path stays an error result that tells the agent to use a `.json` path. Redmine answers 401 on such a path even to a live credential.

### Loose `where`

`tools/list` shows one loose condition for every filter. The description of `where` holds a table of the filters, with each filter's value and what it filters, under the operators it takes. The server still checks each call against the schema of each filter, so a bad filter gets the same error. A full-access listing went from 276K to 200K characters, and its input schemas went from 147K to 71K. The input schema of `issues_list` went from 48,004 to 4,466 bytes. Every input schema is now under 5,000 bytes, so Codex no longer strips their descriptions. A unit test keeps them under that bound.

### People by name

`people_find` returns the id and login of people by name in a project or an issue. It works with any key, unlike `users_list`, which needs an admin key. The 14 tools whose Redmine actions run `require_admin` say "Needs an admin key" in their description. Their 403 says the same and names what works without an admin key.

### Admin tools by key

A key whose user is not an admin no longer gets those 14 tools in `tools/list`, nor the sentence about them in the instructions. Those tools are 14% of a full-access listing. stdio reads `users/current.json` once at start. Over HTTP, the server asks once for each `initialize`, `server/discover`, and `tools/list` request with the key header, and it reuses the key check's call. With OAuth, the server seals the answer into the grant at sign-in. A sign-in through Redmine never counts as an admin's, because the server never requests the `admin` scope. Without an answer, the server lists every tool.

### Short issue items

`issues_list` items carry only `id`, `project`, `tracker`, `status`, `assigned_to`, `subject`, and `updated_on`, plus what `include` names. `fields` adds other fields, and `detailed: true` returns every field. On a test server, a page of 100 went from about 69K to 27K characters. The server rounds hour fields to two decimals in every result except the result of `raw_request`.

### Result budget

List pages, `issue_context`, `issues_get` and the wiki page tools stop at a budget of 32,000 UTF-8 bytes, measured on one copy of the result's JSON. `REDMINE_MCP_MAX_RESULT_BYTES` changes the budget. [Result size](mcp/tools.md#result-size) lists the client limits under it. Russian text takes 1.6 to 1.75 bytes per character, so the server counts the budget in bytes. A page ends before the item that would pass the budget, and `next_offset` points at that item. `issue_context` pages older journals with `journals_before`. A long text in one record comes back in ranges, as [Big single results](#big-single-results) records.

### After phase 4

`--allow-host <hostname>` adds names to the Host check, for a proxy that keeps the client's Host. Off loopback, the flag turns the check on. The server's own JSON-RPC errors carry the request's id. These errors are the 401 for a missing key and the 403s for a refused Origin or Host. The server reads the id only from a body that declares at most 64 KiB and arrives within a second. So a refusal waits at most a second for a slow client. `--allow-origin`, `--allow-host`, and `--allow-client` refuse a `*` at startup.

### Unauthenticated body reads

For a request with an `X-Redmine-API-Key`, the server passes at most 64 KiB, or one second of body arrival, to the MCP SDK before one `GET users/current.json` accepts the key. A refused key gets 401, and an unanswered check gets 503. A started check holds the rest of the body. Small, fast requests cost no extra call. In a measurement, 60 stalled 4 MB uploads with a bogus key all got an answer within about 0.1 s on Node and Bun. Before this change, those uploads held 600 MB, and none got an answer. With the key check in place, the HTTP body limit follows the 5 MB cap of `attachments_upload`, which is about 6.7 MiB of JSON. So a 5 MiB file uploads over HTTP. In one Workers isolate, three concurrent 5 MiB uploads peak at 70 to 100 MB of its 128 MB. Four uploads come close to that limit, and five exceed it.

### Authenticated stalls

Bodies that are still arriving share a per-handler budget, `maxBodyBytesInFlight` (32 MiB). Once a body passes its first 64 KiB, the server charges the budget for the buffer that it reads the body into. A body that needs room takes it from bodies that have not grown by 128 KiB in 5 seconds, and those bodies get 408. If no such body exists, the body that needs room gets 503 with `Retry-After: 5`. Every body must arrive within `bodyTimeoutMs` (300 s). That value is Node's own request timeout, and it gives Bun and Workers a bound. On `main`, Bun under the CLI held stalled bodies past 150 s. This roadmap had said 10 s. The handler reads each body once, as bytes, and passes the parsed message to the MCP SDK. After a refusal partway through a body, the handler reads and drops the rest for 5 seconds, so a client that is still sending can read the answer. One measurement used 60 uploads stopped at 95% of the limit. Live heap went from 794 MB on Node and 778 MB on Bun to at most 29 MB above idle. Another user's 1 MiB upload succeeded beside them.

### Journal details as a readable diff

Redmine returns journal details with ids as strings, such as `status_id` from `"1"` to `"2"`. A normalizer turns those ids into names through the same cached lookups. The readable diff is the main input that a triage agent needs. `issue_context` depends on the normalizer.

The MCP part is done. The normalizer lives in `packages/toolkit/src/workflows/journals.ts`, with the name lookups it needs. `issues_get` shows a long description change, or a multi-line custom field change, with the same diff. [#200](https://github.com/moddi3/redmine-ts/issues/200) plans to export it from the `@redmine-ts/toolkit/workflows` entry, so that scripts get the same diff. `vp run deps:check` checks that no file in `packages/toolkit/src/workflows/` reaches zod, as that entry requires, so the entry can export the normalizer unchanged.

### Inline uploads in create and update

`issues.create`, `issues.update`, `news.create`, `news.update`, and `wiki.update` take `{ file, filename }` entries in `uploads` next to references. Inside the call, they upload those entries in order and then send the record. A failed call carries `error.uploads`, so a retry reuses what Redmine acknowledged. Each of these calls refuses an entry that Redmine would not attach, also in a list of references alone. That covers a missing token, a token Redmine cannot read, a repeated file, and a description over 255 characters, which Redmine drops while it answers success. The toolkit calls the SDK's `checkUploads` for the same checks. The generator finds these operations through the spec's `uploads` component, and the catalog marks them with `inlineUploads`. `attachments.upload` stays, for a reference you keep and for `files.create`. The MCP server keeps the two-step path. An inline form would add about 4K characters to its most-used tool schemas, and over HTTP all files would share one request body. Revisit that choice if agent evals show agents failing the two-step attach.

### Redirects decided by the client

The SDK sends every request with `redirect: "manual"` and decides each redirect itself (#180). A `GET` follows a redirect under `baseUrl` with its credentials, at most 5 in a row. An attachment download or thumbnail also follows one to `https` elsewhere, such as a signed storage URL, with no credential header and no cookies. Every other redirect fails with `moved`, and the client sends nothing to its `location`. That covers any write, a `GET` that leaves `baseUrl`, `http` to `https` on the same host, `https` to `http`, an address with a user name or password, a path that holds an encoded slash or backslash, and a sixth hop. `data.hint` says why. When the redirect names the same API path at another address, `data.base_url` names the `baseUrl` to set. An error from a storage hop fails with `http`, and the client refreshes no token for it. Before, `fetch` followed redirects on every call but four wiki calls. It kept `X-Redmine-API-Key` on a hop to another host, and it sent a `PUT` or `DELETE` again at the new address. Unit tests against local servers cover 301, 302, 303, 307 and 308 with each method, each kind of target, the hop limit, and downloads. The `wiki`, `attachments`, and `subpath` contract tests pass on Redmine 6.1, 7.0 and 7.0 under a subpath. [Handle redirects](sdk/configuration.md#handle-redirects) describes the rule.

### Event URLs without credentials

`onEvent` promised events without credentials, but a `request` event carried each URL as sent. A `rm.request` with `?key=` in its path put the API key in the event. A download redirected to signed storage put the storage signature in the event. Now `core/redact.ts` writes `REDACTED` in place of the API key or the bearer token that the request sent. For an address outside `baseUrl`, it also masks the userinfo, the query, and the fragment. The `location` of a `moved` error in an `error` event gets the same masking, and the thrown error keeps it. The path of an outside address, an error `body`, and a `cause` stay as they are. Unit tests in `packages/sdk/tests/unit/event-urls.test.ts` cover both cases. [Log events without credentials](sdk/configuration.md#log-events-without-credentials) lists what each event carries.

### Spec fixes upstream

The spec left an issue's `project`, `tracker`, `status`, `priority`, `author`, and `parent.id` optional, though Redmine always sends them. `@redmine-ts/sdk` 0.6.0 marked them as required through an overlay correction. The fix went upstream as d-yoshi/redmine-openapi#9 and d-yoshi/redmine-openapi#10, and shipped in the spec tags `6.1.3-r2` and `7.0.2-r2`. The corrections mechanism is gone.

The `6.1.3-r2` spec also declared a wiki page's `project`, which Redmine 6.1 never renders. Once `7.0.2-r2` required it, the generator kept it optional through `overlay.optional`. The fix went upstream as d-yoshi/redmine-openapi#14 and d-yoshi/redmine-openapi#15 and shipped in `6.1.3-r3`. The SDK vendors that tag, and `overlay.optional` is gone.

### Text formatting as config

The API does not say whether an instance uses Textile or CommonMark, so an agent cannot know which syntax to write in notes. The `textFormatting` option of `createRedmineTools` declares the format with Redmine's own names, `common_mark`, `textile`, or `none`, and the MCP server reads it from `REDMINE_MCP_TEXT_FORMATTING`. The instructions then name the syntax to write, and the description of `attachments_upload` shows images in that syntax alone. Without the option, `attachments_upload` still tells the agent to copy the syntax of the issue's text. [Name the text format](mcp/workflow-tools.md#name-the-text-format) shows what each value changes.

### Upload files from local directories

Agents make screenshots in the project they work on, but `attachments_upload` read only from the files directory. In Claude Code sessions from Oct 30 to Nov 6, both sessions that attached screenshots copied them into the files directory first, then made 6 and 16 upload calls in a row.

One `attachments_upload` call now takes up to 20 files and returns one reference per file, in order. [Attach and save files](mcp/workflow-tools.md#attach-and-save-files) describes it, and what a retry sends when a file fails partway. `REDMINE_MCP_READ_DIRS` and `REDMINE_MCP_READ_ROOTS=true` let it read absolute paths in named directories and, over stdio, in the client's MCP roots. Both are off by default, because an upload sends a local file off the machine, and both stay read-only. [Read files from other directories](mcp/workflow-tools.md#read-files-from-other-directories) describes them, and [MCP roots](compatibility.md#mcp-roots) lists which clients share roots.

### Upload files over HTTP with a link

Over `--http` and on Workers, the server has no files directory and no client roots, so a screenshot travelled as base64 inside a tool call. It grew by a third and filled the agent's context. `attachments_upload_link` returns one-time links instead. The agent sends each file with curl, and the server streams it to Redmine's `uploads.json` as the user who asked, with nothing staged. [Send a file over HTTP with an upload link](mcp/workflow-tools.md#send-a-file-over-http-with-an-upload-link) describes the tool, and [Upload links](mcp/security.md#upload-links) the threat model.

- It is a tool of its own, not a mode of `attachments_upload`, because it returns links rather than upload tokens.
- A link carries a random 256-bit token, not an HMAC. One-time use needs server state anyway, so the store holds the record, sealed under a key made from the token.
- The server lists it only with an https public URL, or on localhost, and never over stdio, where the server can read the files itself.
- Workers share links through a Durable Object store. [Workers outside CI](#workers-outside-ci) applies: no test runs the upload in workerd.

The MCP files extension would let a client upload without a shell. The upload route fits a target its draft allows, and the server can offer the extension once a client uses it with a server added by URL. [Upload links](compatibility.md#upload-links) lists the clients.

### Typed RedmineUP Checklists

RedmineUP Checklists is the one plugin with typed support. Other plugins stay on `raw_request` and [the plugin recipes](mcp/plugins.md), and typed issue templates are not planned. Checklists Light serves the REST API, so the support needs no paid edition.

[Redmines with plugins](../docker/README.md#test-plugins-on-redmine-61-and-70) run Checklists Light 4.1.0 and issue_templates 1.2.3 on Redmine 6.1 and 7.0. `REDMINE_MCP_PLUGINS=checklists`, or `plugins: ["checklists"]` in the toolkit, adds `checklists_update` and the checklist in `issue_context`, as [Turn on typed support with the plugins setting](mcp/plugins.md#turn-on-typed-support-with-the-plugins-setting) describes, with the reasons for a setting instead of a tool group. The support lives in `@redmine-ts/toolkit` on top of `rm.request`, so the SDK and its closed `issues_update` schema stay as they are. The tool hides the plugin's index-keyed `checklists_attributes`, the `subject` that every change must send again, the positions that the plugin does not shift, and the changes it drops without an error. The plugin contract tests, `vp run test:plugins` in `packages/toolkit`, run it on both Redmines.

### Report the files a write attached

Six tools take upload tokens. Redmine 6.1 and 7.0 can answer success and drop a file whose new `filename` they reject, so the agent cannot tell from the answer alone which files the record has. Each tool now returns `attachments` and, where Redmine answers success for a dropped file, `not_attached`. [Results](mcp/tools.md#results) describes each one.

- `issues_update` since #160 reads the issue once after the write. `issues_create` reads the files from its own 201 response with `include=attachments`.
- `news_update` reads the news once after its 204. `news_create` answers 204 without the new id, so it reads the project's newest news before the write and the news with the same title after it.
- `wiki_update` reads the files from its 201 for a new page, and reads the page once after a 204 for one that exists.
- `files_create` needs no `not_attached`, because Redmine answers 404 for a file it drops. It reads the file once after its 204.

A failed read after a saved write gives `attachments_unread`, not an error. Measured on 6.1, 7.0 and 7.0 under a subpath on 2026-12-18, before the change.

### Key hiding in `observe` and bearer sources

The tools hide the credential in two more places. They hide it in the `url` that `observe` gets, where a caller wrote it into a path or a query. They also hide each token that a `BearerSource` returns, from the moment the source returns it. Tools built for another source do not hide that token. The download tools read through the client that `text_edit` uses. That client passes a successful response unchanged, so a file keeps its bytes whatever `Accept` header the SDK sends. `text_edit` answers `invalid_input` when hiding one credential forms another in the text. [API keys](mcp/security.md#api-keys) states what the server hides and what it does not.

### Refuse a write over unseen journals

An agent reads an issue, decides on a change, and writes it. Someone can comment, change the status, or reassign the issue in between, and Redmine writes the change anyway. Redmine checks `lock_version` on an issue update, but no REST response returns it. Source: #271.

Done in `@redmine-ts/sdk`: `issues.update` and `issues.transition` take `expect: { last_journal_id }`. The call reads the issue's journals with the write's options first, and refuses with `conflict` and sends nothing when a visible journal has a higher id, or when `last_journal_id` names no visible journal of the issue. `journalsAfter` makes the same comparison on journals already read. Contract tests on Redmine 6.1, 7.0 and 7.0 under a subpath cover a stale proof, a current one, no proof, an emptied journal, another user's private note, a user who reads comments newest first through `as`, and the transition's one read. [Refuse an update over journals you have not read](sdk/writes.md#refuse-an-update-over-journals-you-have-not-read) describes it, and what the check cannot see.

Done in `@redmine-ts/toolkit`: `issues_update`, `issues_apply_update`, `issues_transition`, and `text_edit` on a description take `seen_journal_id`, the id of the newest journal the agent read. The first three pass it to the SDK as `expect`. `text_edit` compares it with `journalsAfter` on the read it already makes, so it adds no request. A refusal is an error result of kind `unseen_journals` that lists the new journals as `issue_context` does, within the result budget, with the key's own journals marked. After a write, the result gives the newest journal id as `seen_journal_id`, and lists in `unseen_after_write` the journals added since the check that are not the write's own. The journal that Redmine splits off private notes for their field changes counts as the write's own. `applyIssueUpdate` takes `seen_journal_id` too, rejects with the SDK's `conflict`, and returns the same report as `journals_after_write`. Contract tests on Redmine 6.1, 7.0 and 7.0 under a subpath cover a refused `issues_update`, `issues_apply_update` and `issues_transition` after another user's comment, a write with a current id, and a write of private notes with a status change. [Refuse a write over journals you have not read](mcp/workflow-tools.md#refuse-a-write-over-journals-you-have-not-read) describes the tools.

Open: whether `seen_journal_id` becomes required, which waits on an eval. One schema in `packages/toolkit/src/tools/seen-journal.ts` serves all four tools, so that change is one line.

## MCP server package

`@redmine-ts/mcp` in `packages/mcp` is a new server built on the 2026-07-28 MCP spec and the official TypeScript SDK v2. Agents increasingly use code mode, so the server optimizes for precise, typed tools instead of a small tool count. The package rests on these decisions:

- Access is full by default, deletes included.
- `--read-only` and `--no-delete`, or `REDMINE_MCP_ACCESS`, narrow access, and the strictest setting wins.
- `raw_request` stays available but obeys the access mode.
- OAuth came after v1. The server is its own authorization server, federated to Redmine's OAuth, with an API-key consent page as the opt-in fallback.

The SDK stays free of `@modelcontextprotocol/sdk`. Source: `docs/architecture.md`.
