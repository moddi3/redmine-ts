---
"@redmine-ts/toolkit": minor
---

The message for `moved` without `page` no longer says that the tool follows no redirects. It ends with the SDK's `hint` instead, and, when the error has `base_url`, with that address as the Redmine URL to use. When Redmine's redirect has no `location`, the message says only that Redmine answered a redirect. A browser's opaque redirect now gives `moved` after one request, where it gave `network` after three.
