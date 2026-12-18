---
"@redmine-ts/toolkit": patch
"@redmine-ts/mcp": patch
---

The upload tools refuse the same entries as before, still before they send anything, and the checks now come from the SDK's `checkUploads`. The refusals of a missing token and of a token Redmine cannot read now name `attachments.upload` where they named `attachments_upload`.
