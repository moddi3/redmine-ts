---
"@redmine-ts/mcp": patch
---

An HTTP call that its client leaves before the server starts it no longer reaches Redmine under protocol 2025-11-25 and earlier. The server answers HTTP 499 with no body, as it already did under 2026-07-28. Such a call reached Redmine before #201 too, and #201 did not cover it.
