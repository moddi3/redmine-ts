---
"@redmine-ts/toolkit": minor
---

Four more tools report the files their uploads attached, as `issues_create` and `issues_update` do.

- `news_update` with `uploads` returns `attachments`, in the order of `uploads`, and `not_attached`, the indexes of the uploads Redmine dropped. It reads the news once after the write.
- `news_create` with `uploads` returns the same fields. Redmine answers it with no id. So the tool lists the project's newest news before the write. After the write, it lists the news again and reads each newer news with the same title.
- `wiki_update` with `uploads` returns the same fields. It adds `attachments` to `include`. For a new page, it reads the files from Redmine's 201 response. For a page that exists, it reads the page once after the 204, at the page a redirected title points at.
- `files_create` returns its file in `attachments`. It reads the file once after the write.
- When a read after a saved write fails, the result has `attachments_unread` in place of the files, and the call still succeeds.
- The four tools refuse an upload before they send anything when it has no token, a malformed token, the same id as another token, or a description over 255 characters.
- `wiki_update` with `include: ["attachments"]` lists a new page's files in the short form of `issue_context`.
