# @redmine-ts/toolkit

## 0.1.0

### Minor Changes

- 6be4825: First release. `createRedmineTools` returns the Redmine tools of `@redmine-ts/mcp` for a program that registers tools itself: each tool's definition with its `tier` and its read-only JSON Schemas, the instructions for the model, a `call` function that returns the same result as the MCP server's `tools/call`, and `readIssue`, which returns the Markdown of the `redmine://issues/{id}` resource. The package imports nothing from the MCP SDK. After `signal` aborts, `call(name, args, { signal })` stops the tool's requests to Redmine and rejects once the step in progress settles. `call` throws `UnknownToolError` for a name that is not a tool. The package also exports the types its functions name, such as `Annotations`, the result budget limits, `DEFAULT_JOURNALS`, `MAX_UPLOAD_BYTES`, `allows` and `isApiPath`, the tool groups of the `tools` option with `TOOL_GROUPS`, `selectTools`, `selectedTools` and `noneListed`, the credential hiding of `redactor`, `hidingKeys` and `forLog`, and `localFiles` from `@redmine-ts/toolkit/node`.

### Patch Changes

- Updated dependencies [6f96959]
- Updated dependencies [f2c0959]
  - @redmine-ts/sdk@0.12.0
