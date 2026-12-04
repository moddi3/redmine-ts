---
"@redmine-ts/mcp": patch
---

A cancelled tool call now stops calling Redmine. The server aborts the call's requests when an HTTP client disconnects or a stdio client sends `notifications/cancelled`, and it sends no more requests for that call. Redmine keeps a write that it received before the cancel. A shared list such as the statuses goes on loading while another call still waits for it.
