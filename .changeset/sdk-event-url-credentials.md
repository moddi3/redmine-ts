---
"@redmine-ts/sdk": minor
---

`onEvent` events no longer carry the client's credentials or a storage signature. A `request` event's `url` shows `REDACTED` in place of the API key or the bearer token that the request sent, whether written as is or percent-encoded. For an address outside `baseUrl`, such as signed storage that a download is redirected to, the `url` also shows `REDACTED` in place of the user name, the password, the query, and the fragment. The `location` of a `moved` error in an `error` event is masked the same way, and the error that the call throws keeps the `location` that Redmine sent. The path of an outside address, an error's `body`, and its `cause` stay as they are.
