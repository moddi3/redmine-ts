---
"@redmine-ts/toolkit": minor
---

`issue_context` and the `redmine://issues/{id}` resource cut a long description or long note to an eighth of `maxResultBytes` in bytes, in place of its first 4000 characters. At the default 32,000 bytes, the overview takes 4,000 bytes, and at the smallest budget of 1,000 bytes it takes 125. A Cyrillic note and a Latin note get overviews of the same bytes. The overview ends at a line break when one falls in its second half. `next_offset` still counts UTF-16 code units.
