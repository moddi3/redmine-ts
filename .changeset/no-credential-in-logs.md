---
"@redmine-ts/mcp": patch
---

A failed key check no longer writes the API key to stderr or `onError` when Redmine's answer repeats it. The check hides keys in each answer as the tools do, also with `--dangerously-reveal-api-keys`. A failed request to Redmine's OAuth token endpoint now logs its status and an RFC 6749 error code only, never other text of the answer. The security page lists each credential form and says whether it is hidden in tool results and in the log.
