---
"@redmine-ts/mcp": patch
---

The OAuth server now refuses a token, code or state that differs from the one it issued only in the unused bits of its last character. It used to read such a value as the one it issued. A client that sends back each value as it got it sees no change.
