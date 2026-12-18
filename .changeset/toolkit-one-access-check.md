---
"@redmine-ts/toolkit": patch
---

`call` refuses a tool whose tier the access mode does not allow before the tool runs, with the `access_denied` error the SDK throws. What a caller now sees:

- `text_edit` in `read-only` reads nothing before it answers `access_denied`. It used to read the text first, and could answer `text_changed` instead.
- A refused `issues_transition` names `op` `transitionIssue` whether `status` is an id or a name. With an id, it used to name `updateIssue`. The refusal of `issues_apply_update` still names `updateIssue`, and the generated tools still name their operation. The other workflow tools name no `op`.
- `checklists_update` with `delete` in `no-delete` reads the checklist, and the SDK refuses the write. `deletes` now says that `` `_destroy` in `checklists_attributes` deletes that record ``, where it said `delete removes checklist items`. An id that the checklist lacks now answers `unknown_item` before that refusal.
