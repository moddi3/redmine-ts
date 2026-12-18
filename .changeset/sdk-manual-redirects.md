---
"@redmine-ts/sdk": minor
---

The client decides every redirect itself, and `fetch` follows none. A `GET` follows a redirect under `baseUrl` with its credentials, at most 5 in a row. An attachment download or thumbnail also follows one to `https` elsewhere, such as a signed storage URL, without `X-Redmine-API-Key`, `Authorization` or cookies. Every other redirect fails with `moved`, and nothing is sent to its `location`. Before, `fetch` followed them, kept `X-Redmine-API-Key` on a hop to another host, and sent a `PUT` or `DELETE` again at the new address.

`moved` gains `hint`, which says why the client stopped and names the `baseUrl` to set when the redirect names the same API path at another address. `location` is now optional, because a browser hides it, and `status` is then 0. `Op.redirect` is gone.

What changes for existing callers:

- An `http` `baseUrl` that relies on the server's upgrade to `https` now fails with `moved`. Set `baseUrl` to the `https` address that `data.hint` names.
- A `baseUrl` alias that redirects to the canonical host, or to another subpath, now fails with `moved`. Set `baseUrl` to the address that `data.hint` names.
- A write that gets a redirect now fails with `moved` instead of reaching the new address too.
- A download redirected to `http` on another host now fails with `moved`. One redirected to `https` elsewhere arrives without credentials.
- To follow every redirect as before, pass a `fetch` that forces `redirect: "follow"`. It sends the API key to any host a redirect names and may send a write twice.
