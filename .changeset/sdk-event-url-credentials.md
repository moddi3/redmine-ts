---
"@redmine-ts/sdk": minor
---

`onEvent` events now mask credentials in URLs. A `request` event's `url` shows `REDACTED` in place of the user name, the password, the value of a `key` parameter, and each query value or path that holds the API key or the bearer token that the request sent, in any encoding. When a request goes outside `baseUrl`, such as a download redirected to signed storage, its `url` also shows `REDACTED` in place of the user name, the password, the query, and the fragment. An `error` event masks the `location` of a `moved` error the same way. The error that the call throws keeps the `location` that Redmine sent. The path of an address outside `baseUrl`, an error's `body`, and its `cause` stay as they are.
