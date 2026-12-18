---
"@redmine-ts/toolkit": patch
---

The `url` that the `observe` option gets now shows `[hidden by @redmine-ts/toolkit]` where a caller wrote the credential into a path or a query, such as through `raw_request`. Redmine still gets the URL as written. With `dangerouslyRevealApiKeys`, `observe` gets the URL unchanged. Results now hide each token of 20 characters or more that a `BearerSource` in `auth.bearer` returns, an earlier token after a refresh included. Only the tools built for that source hide its tokens.
