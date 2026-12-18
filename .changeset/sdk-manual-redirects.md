---
"@redmine-ts/sdk": minor
---

The client now decides every redirect itself, and `fetch` follows none. A `GET` follows a redirect under `baseUrl` with its credentials, at most 5 in a row. An attachment download or thumbnail also follows a redirect to `https` elsewhere, such as a signed storage URL. From that hop on, the client sends no `X-Redmine-API-Key`, no `Authorization`, and no cookies. Every other redirect fails with `moved`, and the client sends nothing to its `location`. Before, `fetch` followed redirects. It kept `X-Redmine-API-Key` on a hop to another host, and it sent a `PUT` or `DELETE` again at the new address.

`moved` gains `hint`. The hint says why the client stopped. When the redirect names the same API path at another address, the hint also names the `baseUrl` to set. `location` is now optional, because a browser hides it, and `status` is then 0. `Op.redirect` is gone.

What changes for existing callers:

- An `http` `baseUrl` that relies on the server's upgrade to `https` now fails with `moved`. Set `baseUrl` to the `https` address that `data.hint` names.
- A `baseUrl` alias that redirects to the canonical host, or to another subpath, now fails with `moved`. Set `baseUrl` to the address that `data.hint` names.
- A write that gets a redirect now fails with `moved`, and the new address gets nothing.
- A download redirected to `http` on another host now fails with `moved`. A download redirected to `https` elsewhere arrives without credentials.
- To follow every redirect as before, pass a `fetch` that forces `redirect: "follow"`. That `fetch` sends the API key to any host a redirect names, and it may send a write twice.
