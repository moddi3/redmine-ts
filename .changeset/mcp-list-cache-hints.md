---
"@redmine-ts/mcp": minor
---

On the 2026-07-28 protocol, `tools/list` and `resources/templates/list` now answer with `ttlMs: 300000` instead of `0`, so a client may reuse either list for 5 minutes. `cacheScope` stays `"private"`, so a shared cache keeps one list for each credential. Clients on a 2025 revision get the same answers as before.
