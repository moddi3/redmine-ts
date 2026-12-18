---
"@redmine-ts/toolkit": minor
---

`createRedmineTools` now sets `idempotentHint` from the SDK catalog's `safety` instead of the HTTP method. A caller that retries the tools marked idempotent no longer retries an update, so it no longer adds a journal twice.

- A tool whose operation is `write` has `idempotentHint: false`. That covers every `POST`, `PUT` and `PATCH` tool, such as `issues_update`.
- `issues_apply_update`, `issues_transition` and `text_edit` have `idempotentHint: false`.
