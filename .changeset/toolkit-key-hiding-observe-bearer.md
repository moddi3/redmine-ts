---
"@redmine-ts/toolkit": patch
---

`createRedmineTools` now hides the credential in the `url` that the `observe` option gets. A caller can write the credential into a path or a query, such as through `raw_request`. Redmine still gets the URL as the caller wrote it. With `dangerouslyRevealApiKeys`, `observe` gets the URL unchanged. `createRedmineTools` also hides each token of 20 characters or more that a `BearerSource` in `auth.bearer` returns. It keeps hiding the 16 newest tokens, so an earlier token stays hidden after a refresh. Tools built for another source do not hide that token.
