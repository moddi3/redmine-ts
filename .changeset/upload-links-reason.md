---
"@redmine-ts/toolkit": minor
"@redmine-ts/mcp": minor
---

`noneListed` returns `{kind: "upload_links", tool}` when the tools select only `attachments_upload_link` and no upload links are set, where it returned the `access` reason. `noneListedText` words it as `no tool that is listed without the uploadLinks option, which attachments_upload_link needs`. The server's startup message for that selection now says to set `REDMINE_MCP_PUBLIC_URL` to an https URL, or an http URL on localhost, and over stdio it says to serve over `--http`. `createRedmineMcpHandler` throws a `TypeError` that says to set `publicUrl`.
