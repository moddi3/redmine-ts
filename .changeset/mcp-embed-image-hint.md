---
"@redmine-ts/mcp": patch
---

The `attachments_upload` description says how to show an uploaded image in notes: `![](shot.png)` where Redmine renders CommonMark, its default, or `!shot.png!` where it renders Textile. It tells the agent to copy the syntax of the issue's notes or description, to use CommonMark when they have no formatting, and to write a space in a CommonMark filename as `%20`.
