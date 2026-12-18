---
"@redmine-ts/mcp": minor
---

Over HTTP with an https public URL, or an http one on localhost, the server lists `attachments_upload_link`. It returns one-time links at `<publicUrl>/uploads/<token>`. The agent sends a file with `curl --data-binary @file <url>`, and the server streams it to Redmine's `uploads.json` as the user who asked, then answers the reference that `attachments_upload` returns. A link works once, expires after 5 minutes, and takes at most 5 MiB, counted while the body streams. A request with another user's credential gets 403. One Redmine credential can have at most 100 links waiting, and a call that asks for more than fit gets none. `REDMINE_MCP_UPLOAD_LINK_MAX_BYTES` and `REDMINE_MCP_UPLOAD_LINK_SECONDS`, or `uploadLinks: { maxBytes, ttlSeconds, store }` in `createRedmineMcpHandler`, change the limits. `memoryUploadLinkStore` and the `UploadLinkStore` type are exported for a store that several processes or Worker isolates share.
