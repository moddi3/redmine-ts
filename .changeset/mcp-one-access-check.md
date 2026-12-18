---
"@redmine-ts/mcp": patch
---

The server takes the order of the access modes from `@redmine-ts/sdk`, and the toolkit refuses a tool that the mode hides before it runs. Over OAuth, a write tool that the token's scope does not allow now gets HTTP 403 `insufficient_scope` without reading anything first. `text_edit` used to read the text and could answer an error result with HTTP 200, and `attachments_upload_link` used to hand out links. The refusal texts of the toolkit change as its changeset says.
