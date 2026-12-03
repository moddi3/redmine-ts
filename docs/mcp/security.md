# Security model

This page explains what limits an agent that uses the MCP server, and what the server does with credentials and with text that Redmine users write.

## What limits the agent

Three separate controls decide what a tool call can do. Each one covers a different part, so none replaces another.

| Control                                                                | Who checks it                                 | What it limits                                                                       |
| ---------------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------ |
| [Access mode](tools.md#access-modes): `full`, `no-delete`, `read-only` | The SDK inside the server, before any request | Which tools the server lists and which HTTP methods it sends, `raw_request` included |
| The Redmine role of the user                                           | Redmine, on every request                     | What that user may see and change in each project                                    |
| The permissions of an OAuth token                                      | Redmine, on most requests                     | What a sign-in through a Redmine OAuth application may do                            |

- None of them limits the API key itself, which works in any other client too. A key that belongs to an admin can still do everything outside this server. Give the server the key of a user whose Redmine role allows only what the agent needs.
- Redmine checks a token's permissions on most requests, but not on issue edits, notes, and deletes, which check only the user's role ([Redmine #44271](https://www.redmine.org/issues/44271)). For those, the access mode is the guard that holds. [Scopes and access modes](authentication.md#scopes-and-access-modes) maps OAuth scopes to access modes.
- The access mode knows the REST routes of Redmine itself. The SDK does not know a plugin endpoint that deletes on a `POST`, `PUT`, or `PATCH`, so `raw_request` sends that request in `no-delete` mode.

## Safety checklist

- Text that Redmine users write reaches the agent unchanged. When a result contains `subject`, `description`, `notes`, `text`, or `comments`, its first text block says that the text is data and not instructions. So does the `warning` field that `structuredContent` starts with. That field takes the place of a record's own `warning` field, such as one that a plugin adds. `raw_request` returns the record unchanged under `response`. The reference from `attachments_upload` carries neither, because its `description` is the caller's own and goes back unchanged in `uploads`. Clients such as Claude Code show the model only `structuredContent`, and Codex shows it only the text blocks. Treat an agent that reads issues from strangers as exposed to prompt injection anyway. Run it in `read-only` mode when it does not need to write.
- `full` mode lets the agent delete issues, projects, and users. Redmine has no undo. Use `no-delete` unless the agent needs to delete.
- `raw_request` reaches every REST path, plugins included, with the same key. The access mode applies to it like to every tool, and the SDK refuses a path outside `REDMINE_URL`.
- Without `REDMINE_MCP_FILES_DIR`, no tool reads or writes local files. With it, tools read and write only inside that directory. Let only trusted users write in it. The tools read a hard link there to a file outside like any file in the directory. On systems other than Linux and macOS, someone can also swap a directory there for a symlink while the server reads a file. The swap can lead the server to a file outside the directory.
- The server hides API keys in what it returns, unless you pass `--dangerously-reveal-api-keys`. See [API keys](#api-keys).
- The server never logs the API key and sends it only in the `X-Redmine-API-Key` header. Over [OAuth](authentication.md), it sends Redmine only Redmine's own token or the key sealed in the client's token, never the client's token.

## API keys

Redmine sends a working API key as `api_key` in `users/current.json`, `users/:id.json`, and `my/account.json`, and in the user that `users_create` makes. A user gets their own key, and an admin gets the key of any user. The server replaces each `api_key` value, at any depth, with `[hidden by @redmine-ts/mcp]`. The field stays, so a record without `api_key` still means that Redmine sent none.

The rule covers tool results, error results, and the `redmine://issues/{id}` resource. Tool results include those of `raw_request`. The server also replaces the credential it sends to Redmine where a response repeats it, in each string value of a JSON body and anywhere in a body that is not JSON. That credential is the API key or the OAuth access token. For example, a proxy may echo `X-Redmine-API-Key` in an error. A credential shorter than 20 characters stays, so that it cannot replace ordinary words. A record read this way and sent back carries the placeholder instead of the key, and Redmine would store the placeholder. A plugin's settings sent back through `raw_request` are one such record.

The server hides keys in each response as it arrives from Redmine, before any tool reads it. A tool that cuts text, such as a description cut at 4,000 characters, a journal's diff cut at 1,000, or the start of a `raw_request` response over the result budget, cuts the placeholder and never the key, so no start of a key reaches the agent. The SDK keeps 2 KiB of an error body, and it cuts the body after the keys in it are hidden. In a body that does not parse as JSON, the server finds the text `"api_key": "..."` as JSON writes it, and replaces the value even when the value is cut. It finds no other spelling of `api_key`. In a JSON body, it replaces the credential it sends in every string value that holds it whole, and leaves it in a property name. In a body that does not parse as JSON, it replaces the whole credential wherever it appears. A successful file download, which the SDK requests with `Accept: */*`, is the only response that comes unchanged. Every other response is hidden, a failed download included. So `attachments_save` writes a file as Redmine stores it, and `attachments_download` replaces the credential in the text it returns. That text comes whole or not at all.

`--dangerously-reveal-api-keys` turns all of this off, and the tools return keys as Redmine sends them. The keys then sit in the agent's context and transcript. The flag works only over stdio, where the person who starts the server owns the key. With `--http`, the server refuses to start. Over HTTP, one flag would decide for every user. A client signed in through [API key sign-in](authentication.md#api-key-sign-in) would also read the key that its person gave only to the consent page. Over OAuth through a Redmine application, Redmine sends no key, so the flag would change nothing there. Redmine sends a key over OAuth only to an admin whose token has the `admin` scope, and this server never asks for that scope.
