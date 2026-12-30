# @redmine-ts/sdk

## 0.19.2

### Patch Changes

- d643136: The SDK now follows the Redmine OpenAPI spec tags `6.1.7-r3` and `7.0.4-r5`. No operation, input, or returned type changes. Descriptions follow the new specs:

  - `projects.archive` says that it archives the project's descendants too. `projects.unarchive` says that it also unarchives the archived ancestors, and that they come back closed when the project has a closed ancestor. `projects.close` and `projects.reopen` get a description, which says that they change the descendants too and need the Close / reopen the project permission.
  - `issues.addWatcher` and `watchers.add` say that Redmine skips inactive users and users who cannot view the resource, and `issues.addWatcher` still returns without error then.
  - The `CreateMembership` type says that Redmine rolls back a batch with `user_ids` when any membership fails validation, and that `user_id` wins when both are set. The old text said that memberships already created could remain.
  - `users.list` says that `name` reads an operator prefix such as `~` or `!` as part of the search text, and that `group_id` replaces any `is_member_of_group` filter in the request or the saved query.
  - The role filters `author.role`, `assigned_to_role`, and `user.role` say that they match the role in the record's project, and what each operator means. Unassigned issues match `{not}` and `{none}` on `assigned_to_role`. The nine relation filters on issues, such as `blocked`, drop the word "relation" from their description.
  - The text filters say that a `raw` value without an operator matches exactly, and that `|` separates several values. `done_ratio` says that a `raw` value can list several percentages with commas, such as `30,40`.
  - `project.status` on issues and time entries says that Redmine ignores it next to one `project_id` without subprojects. `activity_id` on time entries says that a system-wide activity also matches its project-specific overrides.
  - `uploads` asks for each token once per request, and says that Redmine skips an entry with a missing token or a description over 255 characters. `issues.create` says that a repeated token can list the same attachment more than once.
  - `wiki.get` and `wiki.getStartPage` say to send `version` again after a redirect. The project includes say that an included association with no entries comes back as an empty array. `Issue.journals` says that an update with field changes and a private note records two journals.

## 0.19.1

### Patch Changes

- dea4cd2: A filter value under `where` with a line feed is now `invalid_input` before any request, and the error names the filter. Redmine reads a line of such a value that starts with an operator as that operator and the rest of that line alone. It reads `subject: { contains: "a\nb" }` as a search for `a`, and `subject: "a\n~b"` as a search for `b`. The client used to send such a value, and Redmine answered with rows for that one line. A value with a line feed but no line that starts with an operator, such as `subject: "a\nb"`, reads whole, and is refused too. A carriage return alone is sent as before, because Redmine reads it within the line.

  A path parameter with a line feed is now `invalid_input` before any request, and the error names the parameter. Redmine read `project_id: "1\nfoo"` as project 1, and a repository id the same way, so the client returned that project's records instead of a 404.

## 0.19.0

### Minor Changes

- c37f451: `isApiPath(url)` is exported. It says whether `url`, absolute or relative to `baseUrl`, ends in a lower-case `.json` or `.xml`. Redmine answers 401 to a valid key on any other path, so a caller of `rm.request` can tell that 401 from a refused key.

## 0.18.0

### Minor Changes

- 0aa958d: The package exports `ACCESS_MODES`, the access modes least strict first, and `isAtLeastAsStrict(mode, than)`, which is true when `mode` refuses everything that `than` refuses. `Access` is now the type of an entry of `ACCESS_MODES`, with the same three values.
- 2f24036: `issues.update` and `issues.transition` take `expect: { last_journal_id }`, the id of the newest journal you read, or `0` for none. With it, the call first reads the issue's journals with the same options, `as` included, and fails with `conflict` and sends nothing when a journal has a higher id, or when `last_journal_id` names no journal of the issue that this user can see. `issues.transition` asks for the journals in the read it already makes, so it still sends one `GET`. Without `expect`, nothing changes. The error's `data.reason` is `"journals_since"` or `"journal_unknown"`, beside `issue_id`, `last_journal_id`, `newest_journal_id`, and `journals`, the newer journals in ascending order. Its message names ids and a count and never quotes notes, and `JSON.stringify(error)` leaves `journals` out. `conflict` data is now one of two shapes, so code that reads `error.data.status` checks `"status" in error.data` first. The new export `journalsAfter(journals, lastJournalId)` makes the same comparison on journals you already read, with no request. The catalog's `inputSchema` leaves `expect` out, so tool layers built on it do not change.

## 0.17.0

### Minor Changes

- c608f11: `onEvent` events now mask credentials in URLs. A `request` event's `url` shows `REDACTED` in place of the user name, the password, the value of a `key` parameter, and each query value or path that holds the API key or the bearer token that the request sent, in any encoding. When a request goes outside `baseUrl`, such as a download redirected to signed storage, its `url` also shows `REDACTED` in place of the user name, the password, the query, and the fragment. An `error` event masks the `location` of a `moved` error the same way. The error that the call throws keeps the `location` that Redmine sent. The path of an address outside `baseUrl`, an error's `body`, and its `cause` stay as they are.
- f2ebd51: `issues.create`, `issues.update`, `news.create`, `news.update`, `wiki.update` and `documents.create` now refuse four kinds of `uploads` entries that Redmine would not attach, with `invalid_input`, before they send anything. They refuse an entry without a token, a token that Redmine cannot read, two tokens of one file, and a `description` over 255 characters after Redmine strips its ends. Redmine answered such a `description` with success and dropped the file. The check leaves `filename` alone, and Redmine still drops a file whose name it refuses, such as one over 255 characters. The check also runs on a list of references alone. The error names the entry, such as `uploads[1].description is 300 characters`. The new export `checkUploads(uploads)` runs the same checks without a request and returns the attachment id of each token.

## 0.16.0

### Minor Changes

- bc99f69: A `GET` of one record, such as `issues.get`, now rejects when Redmine answers 2xx with an empty body or without an object under the root key. It used to resolve to `undefined`. The call throws a `RedmineError` of kind `protocol` with `data.reason` `"missing_record"`. `data.status` holds the status, and `data.body` holds up to 2 KiB of the response. Code that switches on `data.reason` gets this new value.

  A write that answers this way still resolves, because Redmine made the change.

  With `as`, a `users/current.json` answer without `user` now fails with `missing_record` in place of `switch_user_rejected`. The client sends nothing as the other user in either case.

  `issue_context`, `text_read`, `text_edit` and `issues_apply_update` now return a tool error that names the status and the body, where they threw a `TypeError` before. API keys in that body are hidden, as in every other result. When the read after a write gets such an answer, the write still succeeds.

## 0.15.0

### Minor Changes

- b01e1af: A call option `fetch` sends one call's requests in place of the client's `fetch`. The call still counts against `maxConcurrent`, so `rm.with({ fetch })` gives a derived client that shares the limit.

## 0.14.0

### Minor Changes

- 10e8420: The client no longer sends the API key to another host, and no longer sends a write again, when Redmine answers with a redirect outside `baseUrl`. Before, `fetch` followed every redirect. It kept `X-Redmine-API-Key` on a hop to another host, `https` to `http` included, and it sent a `PUT` or `DELETE` with its body again to the new address.

  The client now decides every redirect itself, and `fetch` follows none. A `GET` follows a redirect under `baseUrl` with its credentials, at most 5 in a row. An attachment download or thumbnail also follows a redirect to `https` elsewhere, such as a signed storage URL. From that hop on, the client sends no `X-Redmine-API-Key`, no `Authorization`, and no cookies. Every other redirect fails with `moved`, and the client sends nothing to its `location`.

  The client also refuses a redirect to an address with a user name or password, and one whose path under `baseUrl` holds `%2F` or `%5C`. An error from a storage hop fails with `http` and its status, and the client refreshes no token for it.

  `moved` gains `hint` and `base_url`. The hint says why the client stopped. When the redirect names the same API path at another address, `base_url` names the `baseUrl` to set, and so does the error message. `location` is now optional, because a browser hides it, and `status` is then 0. `Op.redirect` is gone.

  What changes for existing callers:

  - An `http` `baseUrl` that relies on the server's upgrade to `https` now fails with `moved`. Set `baseUrl` to the server's real `https` address. `data.base_url` names it.
  - A `baseUrl` alias that redirects to the canonical host, or to another subpath, now fails with `moved`. Set `baseUrl` to the canonical address. `data.base_url` names it.
  - In a browser, every redirect now fails with `moved`, even one within `baseUrl`, because the browser hides where it points. Set `baseUrl` to the server's real address.
  - A write that gets a redirect now fails with `moved`, and the new address gets nothing.
  - A download redirected to `http` on another host now fails with `moved`. A download redirected to `https` elsewhere arrives without credentials.
  - To follow every redirect as before, pass a `fetch` that forces `redirect: "follow"`. That `fetch` sends the API key to any host a redirect names, and it may send a write twice.

## 0.13.0

### Minor Changes

- 484593d: `no-delete` refuses a request whose body or query has `_destroy` inside a field that ends in `_attributes`, at any depth and on any route, because Rails then deletes that nested record. A plugin update such as a RedmineUP Checklists item removal through `issues/{id}.json` used to go through. `_destroy` set to `false`, `0`, `"0"`, `"f"`, `"F"`, `"false"`, `"FALSE"`, `"off"`, `"OFF"`, `null`, or `""` keeps the record, and the request goes out.

## 0.12.0

### Minor Changes

- f2c0959: The SDK now follows the Redmine OpenAPI spec tags `6.1.7-r2` and `7.0.4-r4`.

  - `issues.create`, `projects.create`, `users.create`, `groups.create`, and `wiki.update` take `include`, as `get` does, and the result type marks the included associations as present. Each create input type takes the include as a type parameter, such as `CreateIssueInput<I>`, with a new type per operation, such as `CreateIssueInclude`.
  - `issues.create` returns `Issue` instead of `IssueSummary`, because Redmine sends the full issue.
  - `wiki.update` without `include` returns `WikiPage | undefined` as before. The generator now keeps `undefined` on a response that Redmine can leave empty when the call also takes `include`.
  - A custom field value in a create or update body can be `{ token }`, an upload token for a file custom field. `CustomFieldRequestValueType` gains that member.
  - Descriptions follow the new specs. `query_id` now says that a project's saved query needs that project in `where.project_id`. `time_entries.list` says on `from` and `to` that Redmine ignores them next to `query_id`. `users.list` says that Redmine applies `name` and `group_id` next to `query_id`. `issues.update` says that `null` and `""` both clear `assigned_to_id`. Redmine 6.1.7 and 7.0.4 clear it with `null`, and the client still sends `""` for older releases.

### Patch Changes

- 6f96959: `RedmineError.is` now recognises an error from another copy of `@redmine-ts/sdk`, and `instanceof RedmineError` still does not. Two copies load when two packages resolve the SDK to different installs. `RedmineError.is(error)` without a kind tells whether a value is a `RedmineError` at all. An error from an earlier release is recognised only by its own copy, as before. When a custom `fetch` throws a `RedmineError` of another copy, the client now treats it as one of its own copy and no longer wraps it as a `network` error.

## 0.11.0

### Minor Changes

- e795f1e: Two inputs that Redmine ignores next to `query_id` now throw `invalid_input` before any request. `timeEntries.list` refuses `from` and `to` next to `query_id`, because Redmine reports the saved query's own period instead. `issues.list` refuses `paging: "keyset"` next to `query_id`, because Redmine ignores the keyset's `issue_id` bound and every page would be the first. `sort` and `include` still work next to `query_id`.
- 6d4f0f0: A wiki title renamed, or moved to another project's wiki, with a redirect makes `wiki.get`, `wiki.getVersion`, `wiki.delete` and `wiki.getStartPage` fail with the new error kind `moved`. `data.page` holds the page's current `project_id` and `wiki_page_title`, and `data.location` says where the redirect points. These four calls do not follow a page move, so a delete by an old title is sent once and never repeated at the new address. `wiki.delete` reports every redirect as `moved`, also one to another scheme or host, so point `baseUrl` at the address the server redirects to when that address is the server's real one. A proxy that ends TLS without `X-Forwarded-Proto` makes Redmine redirect to `http://`, where an API key travels in clear text. The three reads follow any redirect that is not a page move. In a browser a manual redirect is opaque, so a read there follows no redirect and fails with `http` and status 0. Before, the reads failed with `not_acceptable` and the delete with an `http` 422, and neither named the page. Every other call follows redirects as before.

## 0.10.0

### Minor Changes

- 629a67b: Types now come from the Redmine OpenAPI specs `6.1.6-r6` and `7.0.3-r7`.

  Some types changed in ways that can break a build:

  - `Journal.notes` is `string | null`. Redmine sends `null` on the journal of property changes that it splits from private notes.
  - `news.list` and `news.listByProject` return the new `NewsSummary`, which has no `attachments` or `comments` and has `summary: string | null`. `news.get` still returns `News`.
  - `Pref.warn_on_leaving_unsaved` is `"0" | "1"`, not `boolean`, on `users.create`, `users.update` and `myAccount.update`. Redmine reads any value other than the string `"0"` as on, so `false` turned the warning on.

  New methods: `issues.deleteMany`, `timeEntries.deleteMany`, `wiki.getStartPage`, and the `watchers` namespace with `add` and `remove`, which work on several issues at once.

  New and wider inputs:

  - `issues.create` takes `copy_from`, `link_copy`, `copy_attachments` and `copy_subtasks`, and `subject` is optional.
  - `issues.delete` takes `todo` and `reassign_to_id` for the time logged on the issue.
  - `projects.create` makes `identifier` optional. Redmine still answers 422 without one unless the setting for sequential project identifiers is on.
  - `assigned_to_id` takes `"me"`, and on `issues.update` also `""`. On `issues.update`, `null` clears the assignee as before, and the description now says so.
  - `hours` and `estimated_hours` take a duration string such as `"1:30"`.
  - `issues.addWatcher`, `memberships.create` and `groups.addUser` take `user_ids` beside `user_id`, and `user_id` is optional.
  - `relations.create` takes an array of ids or a comma-separated string in `issue_to_id`, and `relation_type` is optional.
  - `search.list` and `search.listByProject` make `q` optional. `search.listByProject` takes `projects` and the `all`, `my_projects` and `bookmarks` scopes.
  - `projects.list`, `users.list` and `timeEntries.list` take `cf_` filters and `query_id`. `projects.list`, `users.list` and `files.list` take `sort`, and `users.list` takes the `is_member_of_group` filter under `where`, with `{not}`, `{any: true}` and `{none: true}`. `news.list` takes `project_id`, `wiki.get` takes `version`, and `queries.list` takes `type`.
  - `mail_notification` takes `"only_my_watches"` on `users.create`, `users.update` and `myAccount.update`. Redmine 6.1 answers it with 422. `pref.auto_watch_on` takes `"issue_assigned_to_me"`, which Redmine 6.1 stores and ignores. Both descriptions say they need Redmine 7.0 or newer.
  - Time entry `comments` and `issue_id`, news `summary` and version `description` accept `null`.

  Fields that are always sent are now required: `Journal.user`, the author of news and wiki pages, and `CustomField.customized_type`. Memberships carry `group_anonymous` and `group_non_member` when the membership belongs to one of those groups. `memberships.update` warns that an empty `role_ids` answers 422 and still deletes the membership.

  `wiki.get`, `wiki.getVersion` and `wiki.delete` no longer repeat the spec's 302 for a title renamed with a redirect, which this client never returns. Their descriptions say what a caller gets instead: `not_acceptable` (406) from the reads, and an `http` error with status 422 from `wiki.delete`, which leaves the page in place.

  Descriptions that the specs wrote for raw Redmine now say what this client does:

  - `Issue.journals`, `Issue.changesets` and `News.comments` come oldest first whatever the user's `comments_sorting` preference. Only with `normalize: false` does a `desc` preference reverse them.
  - `query_id` says what each list takes next to it: one `project_id` in `where` on `issues.list` and `timeEntries.list`, an empty `where` elsewhere, and on time entries no `from` or `to`, which Redmine ignores there. The client refuses other filters next to `query_id` with `invalid_input`, where Redmine would ignore them.
  - `search.list` and `search.listByProject` return `total_count: 0` for a query with no usable tokens, where Redmine sends `null`.
  - `include` is described as a list, since it takes an array, not a comma-separated string.

## 0.9.1

### Patch Changes

- ebacb07: Generate from the spec tag `6.1.3-r3`. `WikiPage.project` is marked `@since 7.0`, because Redmine 6.1 never sends it.

## 0.9.0

### Minor Changes

- 0e5d3ca: Generate from the spec tags `6.1.3-r2` and `7.0.2-r2`. `groups.create` now requires `name`, which Redmine always required. Issue relations, changesets, attachment authors and child trackers are typed as always present. The issue date filters document UTC timestamps, and the `where` legend says that a lower bound on a time also matches the second before it.

## 0.8.0

### Minor Changes

- 11c4676: A bearer `token()` that throws or rejects now fails the call with the new error kind `credentials` instead of `network`, with the error as `cause`. The client no longer retries it, so retry inside `token()` if its source can fail briefly. A `switch` over `kind` that checks for every kind needs a `credentials` case.

## 0.7.2

### Patch Changes

- 53d8b12: The READMEs on npm are shorter and link to task guides on GitHub. The SDK README keeps the install steps, the requirements, the quickstart, and what the client catches. It links to guides for reading data, writing records, configuration, errors, and the reference. The MCP README keeps the quick start for Claude Code. It links to guides for each client, the shared server with OAuth, the tools, the settings, authentication, and embedding. Runtime behavior is unchanged.
- 815be14: The client now refuses a number that has no wire form with kind `invalid_input`, before anything is sent. A `NaN` or `Infinity` in a typed body went out as `null`, so `issues.update({ issue_id: 42, estimated_hours: NaN })` cleared the field. In a path parameter, a query value, or a `where` filter it went out as the word `NaN`. Redmine answered 404 for `issues/NaN.json` and read `limit=NaN&offset=NaN` as its defaults. A typed body also refuses a function, which was dropped, and a bigint or a circular object, which threw a raw `TypeError`. Typed and `rm.request` bodies refuse an `undefined` array item, which went out as `null`. `Listing.page()` refuses an `offset` that is not a whole number from 0 and a `limit` that is not a whole number from 1.

  A `BearerSource.token()` that never settles no longer holds the call and its concurrency slot. The wait for `token()` counts against `timeoutMs`, and the call's `signal` ends it without cancelling the token promise. A `token()` that throws or rejects fails the call as `network`, with the error as `cause`. Before, the raw error escaped. A caller that aborts while a shared `refresh()` runs stops waiting, and the refresh goes on for the other callers.

  `timeoutMs` takes a positive number up to 2147483647, on the client and per call, and anything else is `invalid_input`. Before, a per-call `NaN`, `Infinity`, `0`, or negative value timed out after about 1 ms, and so did `2 ** 31` at either level.

## 0.7.1

### Patch Changes

- 829396f: `access: "no-delete"` now also refuses the updates that make Redmine delete records, with kind `access_denied` before the update is sent: `journals.update` with blank `notes`, `issues.update` or `wiki.update` with `deleted_attachment_ids`, and `memberships.update` with `role_ids` that name none of the membership's current roles. Redmine drops the roles a key cannot manage, so a membership update with roles in `role_ids` first reads the membership with one `GET`. The check reads the request as it would be sent, so `rm.request` to those routes is refused too, with PUT or PATCH, `.json` or `.xml`, and fields in the query string. The error's new `data.deletes` says what Redmine would delete. A method refusal has no `deletes`, as before.

  The `journals.update` description now covers both behaviors. Redmine 6.1.0 to 6.1.3 and 7.0.0 delete a journal left with empty `notes` and no `details`. Later releases keep it, but `include=journals` leaves it out until it has notes again.

- da27f53: The `where` description of the issue, project and user lists now says that their timestamp filters, such as `updated_on`, also take a UTC time to the second, such as `2026-10-31T08:00:00Z`. Redmine then compares the time, not only the day.

## 0.7.0

### Minor Changes

- 948cfac: Call options take `onResponse`, which gets the status of each response the call receives, retries included. The last one is the response the call resolved with, so `rm.request` callers can tell a 201 or a 202 from a 200:

  ```ts
  let status = 0;
  const body = await rm.request(
    { method: "POST", path: "issues.json", body: { issue: { project_id: 1, subject: "New" } } },
    { onResponse: (response) => (status = response.status) },
  );
  ```

- 43d3da7: `where` refuses filters Redmine drops without an error, on every request. `category_id` and `subproject_id`, and `issue.category_id` on time entries, need one `project_id`, and `query_id` takes no filter but one `project_id`. Before, both went out in the short form and came back wider than asked.

  `status_id`'s `"open"`, `"closed"` and `"any"` stand alone. `{ not: "closed" }` now means open and `{ not: "open" }` closed. Before, they went out as `!closed` and `!open`, which Redmine reads as a status id, so every issue came back. A word in a list, such as `["open", 3]`, is `invalid_input`, where Redmine read it as open issues and dropped the 3.

  `contains` on `parent_id`, `child_id`, and `issue_id` and `issue.parent_id` on time entries takes the id as a number too.

  Filter descriptions in the catalog and the JSDoc use the `where` grammar: a summary, the value, and the forms the filter takes. Redmine's own syntax stays on the `raw` form. Every filter's description now names its value, such as `issue id` for the relation filters, `group id` and `role id`.

### Patch Changes

- 86e9cd4: An inline upload that passes a `ReadableStream` another call is sending at the same moment now gets `invalid_input` before it sends anything, as one made after that call does. It failed at `fetch` as `network` before. A call that fails before it sends its stream releases it, so a later call can upload it.

## 0.6.0

### Minor Changes

- 55df491: `Issue` and `IssueSummary` now type `project`, `tracker`, `status`, `priority` and `author` as required, and `id` as required in `parent` (#65). Redmine sends them on every issue that `issues.get`, `issues.list` and `issues.create` return. Under `strict`, `issue.project.name` now type-checks without `?.`, and so does `issue.parent.id` once `issue.parent` is checked. The redmine-openapi spec leaves these fields optional, so the generator corrects it until upstream does. The catalog's output schemas for these methods require the fields too.

  This can break the type check of code that builds an `Issue` or `IssueSummary` by hand, such as a mock or a test fixture. Such code must now set all five fields, and `id` in any `parent`.

## 0.5.0

### Minor Changes

- d49ab0f: `issues.get` returns `journals` and `changesets` oldest first, and `news.get` returns `comments` oldest first, for every API key. `rm.request` and clients from `rm.with` return the same order.

  Before, the order followed the **Display comments** setting of the key's user. Redmine builds each list oldest first and reverses all of it for a user who reads comments in reverse chronological order. The REST API does not send that setting, so the client reverses a list when its first entry is later than its last. Journals compare by `created_on`, then `id`. Changesets compare by `committed_on`, and two with the same time stay as sent, because the API sends no changeset id. Comments come in `id` order, because the API sends no comment date. That is the order they were posted in, and it differs from Redmine's order only for a comment whose date was set or changed in the database, such as by an import.

  To show newest first in a UI, reverse the list. To keep Redmine's order, pass `normalize: false`.

### Patch Changes

- d0dbb5b: `issues.list` and `timeEntries.list` now accept a `project_id` filter with a list of ids, `{ not }`, `"mine"`, `"bookmarks"` or a `raw` condition such as `1|2`. Before, Redmine answered 404 to each of them, because it reads `project_id` as the one project to scope the request to. The client now sends such a request in Redmine's long filter form (`f[]`, `op[...]`, `v[...][]`) with every other filter of the `where`. For issues, it adds the open-status filter that the short form starts from, so the results still leave out closed issues unless `status_id` says otherwise.

  - One id or one identifier goes out as before and still includes the issues of subprojects, and so does a list with one id. A list of two or more ids does not include them, the same as the project filter in Redmine's issue list. `{ not: id }` excludes only that project, not its subprojects.
  - A standard filter next to such a `project_id` reads its value the way Redmine reads the short form. A custom field there takes an object condition or a plain value. Its `raw`, or a plain value that starts with `<`, `>`, `!`, `*`, `~`, `^` or `$`, fails with `invalid_input`, because Redmine reads those by the field's format, which the client does not know.
  - `category_id` and `subproject_id`, and `issue.category_id` on time entries, fail with `invalid_input` next to such a `project_id`. Redmine offers them only inside one project and drops them from any other query, so the results would leave the filter out. `query_id` fails the same way, because Redmine runs a saved query without reading the long form's filters, `project_id` included.
  - An identifier in a list of two or more ids or under `{ not }` now fails with `invalid_input` before the request. Redmine compares those values with project ids and would match nothing.

- 5dc6521: The README names the spec tag this release is generated from, `7.0.2-r1`, instead of `7.0.1-r1`. It now opens with what the client catches before a request, and names Bun 1.4.4 as the version CI tests.

## 0.4.0

### Minor Changes

- ee5d737: `issues.create`, `issues.update`, `news.create`, `news.update` and `wiki.update` take files in `uploads`. The call uploads each `{ file, filename, content_type?, description? }` entry to `uploads.json`, one at a time in list order, then sends the record with a reference to each file. References from `attachments.upload` can sit in the same list, and `attachments.upload` is unchanged. Before the first request the client checks `access`, the declared version, each file entry and the record's input, so a refused call stores nothing.

  When such a call fails after those checks, `error.uploads` holds your entries with each file Redmine acknowledged replaced by its reference. Pass it back as `uploads` to retry without sending those files again. It stays out of `toJSON`, because a token lets other users attach the file. A `ReadableStream` that is locked, appears twice, or was already sent by an earlier upload is refused before anything is sent.

  `uploads` is now typed `UploadEntry[]`, and `InlineUpload` and `UploadEntry` are exported. `CatalogEntry.inlineUploads` names the input that takes files, and every catalog input schema is unchanged.

## 0.3.1

### Patch Changes

- bda4eaa: Vendor the Redmine OpenAPI spec 7.0.2-r1. `Issue.children` is now the recursive `IssueChild[]`, with `id` and `subject` required and nested `children`, which Redmine 6.1 and 7.0 both send. Descriptions in the types and the catalog pick up 7.0.2's notes on comma-separated id lists, the default assignee, and which children and memberships are visible.

## 0.3.0

### Minor Changes

- 9c54bb6: The client type follows `access`. With a literal `access: "read-only"`, the client has only the methods that send `GET`: reads, listings, `attachments.download` and `attachments.thumbnail`. `issues.transition`, `attachments.upload` and every other write are gone, and `rm.request` takes only `method: "GET"`. With `"no-delete"`, the methods that send `DELETE` are gone, and `rm.request` does not take `"DELETE"`. `rm.with()` keeps the access, and `Redmine` takes it as a second type parameter, as in `Redmine<"7.0", "read-only">`.

  Code that called a write on a literal read-only client, which failed at runtime with `access_denied`, no longer compiles. An access typed `Access`, such as one read from an environment variable, keeps every method. The runtime refusal is unchanged.

## 0.2.1

### Patch Changes

- 8a0e64e: Fix `issues.update({ issue_id, assigned_to_id: null })`, which Redmine silently ignored. The client now sends `""` for that field, which clears the assignee. Every other nullable field already cleared with `null`.

  Fix filters that took a list of ids but matched only the first one. `where: { issue_id: [4, 9] }` returned issue 4 alone, because Redmine splits `issue_id`, `parent_id`, `child_id`, `done_ratio`, the relation filters (`relates`, `blocks`, and the rest) and `issue.parent_id` on time entries on commas, not on `|`. The client now sends `4,9` for those filters, for `=` and `not` lists. Ranges and every other filter are unchanged.

## 0.2.0

### Minor Changes

- f79c38b: Add `access` to `createRedmine`. `"read-only"` sends only `GET` requests and `"no-delete"` refuses `DELETE`. Any other request fails with the new error kind `access_denied` before anything is sent, for every method, listing, `issues.transition`, `attachments.upload` and `rm.request`. The default, `"full"`, changes nothing.

  Add the `@redmine-ts/sdk/catalog` entrypoint for tool layers such as MCP servers. `catalog` has one entry per client method with its id, namespace and verb, title, description, docs link, HTTP method, safety class, versions, stability, a JSON Schema (draft 2020-12) of its input, and a JSON Schema of the item it returns. It is a separate entrypoint, so the main bundle does not grow.

## 0.1.0

### Minor Changes

- b390f92: First release. A typed, zero-dependency client for the Redmine REST API, for Redmine 6.1 and 7.0. Types and operations are generated from the community Redmine OpenAPI spec. It covers every resource in the spec, filters lists with typed operators, pages with `for await`, uploads and downloads attachments, impersonates users, and throws one `RedmineError` type with a `kind` for each failure.
