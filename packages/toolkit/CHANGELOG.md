# @redmine-ts/toolkit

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
