---
"@redmine-ts/toolkit": minor
---

The overview of a long description or note in `issue_context` and `readIssue` takes an eighth of `maxResultBytes`, in place of 4000 characters. The toolkit counts it in bytes of compact JSON, as it counts the result budget. The overview takes 4,000 bytes at the default budget and 125 bytes at the smallest. `next_offset` still counts UTF-16 code units.
