---
"@redmine-ts/mcp": patch
---

The server hides its API key in each Redmine response as it arrives, before a tool cuts any text. A description, a note, a journal's diff or an error body cut through the key no longer shows the start of the key.
