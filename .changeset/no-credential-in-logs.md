---
"@redmine-ts/mcp": patch
---

A failed key check no longer writes the API key to stderr or `onError`, wherever Redmine's answer or a thrown `fetch` error repeats it: in the message, an error body, a `Content-Type`, an `X-Request-Id`, or a cause. The server replaces the key in the whole error as it does in an error result, also with `--dangerously-reveal-api-keys`, and replaces the bearer token in an error that a `verifier` throws. A `REDMINE_API_KEY` with a control character inside it, such as a line break, now stops the server at startup, and API key sign-in refuses such a key without sending it. A failed request to Redmine's OAuth token endpoint now logs its status and an RFC 6749 error code, or the name of the error it threw, and never the form it sent. The security page lists each credential form and says whether it is hidden in tool results and in the log.
