---
"@redmine-ts/mcp": patch
---

`raw_request` no longer returns a `response_text` a few characters shorter than the budget allows when the response holds characters outside the Basic Multilingual Plane, such as emoji. Each cut the size search tries now ends on a whole character, so a longer cut is never smaller and the search finds the longest start that fits.
