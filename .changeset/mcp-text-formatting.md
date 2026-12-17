---
"@redmine-ts/mcp": minor
---

`REDMINE_MCP_TEXT_FORMATTING` declares Redmine's Text formatting setting: `common_mark`, `textile`, or `none`. The server then names only that syntax. The instructions tell the agent which syntax to write, and the description of `attachments_upload` shows images in that syntax alone, without the advice to copy the syntax of the issue's text. `none` says that no syntax shows an image in notes. The `textFormatting` option of `createRedmineMcpServer` and `createRedmineMcpHandler` takes the same values. An unknown value stops the server at startup and lists the valid values, and the options throw a `TypeError` for one. Without the setting, the server's answers stay the same.
