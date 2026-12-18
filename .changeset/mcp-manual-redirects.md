---
"@redmine-ts/mcp": minor
---

The server no longer sends the API key to another host, and no longer sends a write again, when Redmine answers with a redirect outside `REDMINE_URL`. Before, it followed every redirect. It kept the API key on a hop to another host, `https` to `http` included, and it sent a `PUT` or `DELETE` again to the new address.

A read now follows a redirect only within `REDMINE_URL`. A file download, such as `attachments_download`, also follows a redirect to `https` elsewhere, without the API key. Every other redirect fails with the kind `moved`, and the tool sends nothing to its `location`. The message says why the tool stopped. When the redirect names the same API path at another address, the message names that address.

- A `REDMINE_URL` on `http` that relies on the server's upgrade to `https` now fails with `moved`. So does an alias that redirects to the canonical host. Set `REDMINE_URL` to the server's real `https` address, which the message names.
- Over OAuth, a 401 from outside `REDMINE_URL`, such as signed storage, stays a tool error and does not end the sign-in.
- A write that gets a redirect fails with `moved`. A `raw_request` to a plugin route that answers a write with a redirect now reports `moved` instead of `not_acceptable`.
