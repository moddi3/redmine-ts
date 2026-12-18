# @redmine-ts/toolkit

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
