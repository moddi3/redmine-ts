---
"@redmine-ts/toolkit": minor
---

`@redmine-ts/toolkit/workflows` exports `applyIssueUpdate(rm, lookups, update)`. It updates an issue given by names: it resolves the names as `resolveIssueUpdate` does, sends one update when every name resolves and something changes, and reads the issue back. The typed result says whether the update was refused, unchanged or written, and after a write lists the changes Redmine applied, the ones it left out, the journal that holds the notes, and whether a read after the write failed. The entry also exports its types, `AppliedIssueUpdate`, `IssueUpdateToApply`, `NotApplied` and `AddedJournal` among them.
