---
"@redmine-ts/toolkit": minor
"@redmine-ts/mcp": minor
---

A tool follows a redirect only when it reads within `REDMINE_URL`, or downloads a file from `https` elsewhere without the API key. Every other redirect fails with the kind `moved`, and the tool sends nothing to its `location`. The message says why and names the address to set as `REDMINE_URL` when the redirect names the same API path there. A `REDMINE_URL` on `http` that relies on the server's upgrade to `https`, or an alias that redirects to the canonical host, now fails this way. Set `REDMINE_URL` to the address the message names. A write that gets a redirect, such as a `raw_request` to a plugin route that answers with one, fails with `moved` instead of `not_acceptable`.
