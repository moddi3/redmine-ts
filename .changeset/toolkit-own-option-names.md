---
"@redmine-ts/toolkit": minor
---

The tool texts name only the options of `createRedmineTools`. They no longer name the environment variables, flags, or OAuth sign-in of `@redmine-ts/mcp`, and they no longer say "this server".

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
