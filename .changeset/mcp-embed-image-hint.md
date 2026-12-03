---
"@redmine-ts/mcp": patch
---

The `attachments_upload` description says how to show an image in notes: `![](shot.png)` where Redmine renders CommonMark, or `!shot.png!` where it renders Textile. It tells the agent to copy the syntax of the issue's notes or description, to use CommonMark when they have no formatting, and to write a space in a filename as `%20`, `(` as `%28`, and `)` as `%29`.
