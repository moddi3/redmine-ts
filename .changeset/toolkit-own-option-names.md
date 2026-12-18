---
"@redmine-ts/toolkit": minor
---

The tools name only the options of `createRedmineTools`, and no longer name the environment variables, flags, or OAuth sign-in of `@redmine-ts/mcp`. A refusal of `call` names the `plugins` option or the `tools` option. A 401 says to check the credentials in `auth`. A redirect to another address says to use that address as `baseUrl`. A version refusal names `version`. The descriptions of `raw_request` say that `path` is relative to the base URL. Texts that said "this server" now name the access mode, the files directory, or `text_read`.

`noneListed` returns a `NoneListed` reason instead of a string: `{kind: "plugin", plugin, tool}`, `{kind: "files_dir", tool}`, or `{kind: "access", access, version}`. Your program words the reason with its own settings. `noneListedText(reason)` returns the reason in English with the options of `createRedmineTools`.

The JSON of a `raw_request` 401 on a path outside Redmine's API carries `outside_api: true`.
