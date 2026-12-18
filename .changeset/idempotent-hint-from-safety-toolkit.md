---
"@redmine-ts/toolkit": minor
---

`createRedmineTools` now sets `idempotentHint` from the SDK catalog's `safety` instead of the HTTP method, so a caller that retries on the hint never adds a journal twice.

- A tool whose operation is `write` has `idempotentHint: false`. That covers every `POST`, `PUT` and `PATCH` tool, such as `issues_update`.
- `issues_apply_update`, `issues_transition` and `text_edit` have `idempotentHint: false`.
