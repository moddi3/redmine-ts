---
"@redmine-ts/toolkit": minor
---

`attachments_download` returns a text attachment up to 5 MiB, up from 100 KiB, and holds to the result budget. A text that fits comes whole. A longer one comes as its first range in `text`, with `text_range` `{offset, next_offset, total_length, remaining, uri, hash}` and a resource link to `redmine://attachments/{id}`, and `text_read` pages the rest. A text over 5 MiB still returns `content: "none"` and a note, and nothing is downloaded.

- The output schema changes: `text` can hold the first range of the text, and `text_range` is new.
- The `tools` option lists `text_read` beside `attachments_download`.
- The server's credential is hidden in the whole text of an attachment before it is cut, so no range holds part of it. A read of `redmine://attachments/{id}` through `readText` now hides it too.
