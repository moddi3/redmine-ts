---
"@redmine-ts/sdk": minor
---

The client no longer sends the API key to another host, and no longer sends a write again, when Redmine answers with a redirect outside `baseUrl`. Before, `fetch` followed every redirect. It kept `X-Redmine-API-Key` on a hop to another host, `https` to `http` included, and it sent a `PUT` or `DELETE` with its body again to the new address.

The client now decides every redirect itself, and `fetch` follows none. A `GET` follows a redirect under `baseUrl` with its credentials, at most 5 in a row. An attachment download or thumbnail also follows a redirect to `https` elsewhere, such as a signed storage URL. From that hop on, the client sends no `X-Redmine-API-Key`, no `Authorization`, and no cookies. Every other redirect fails with `moved`, and the client sends nothing to its `location`.

The client also refuses a redirect to an address with a user name or password, and one whose path under `baseUrl` holds `%2F` or `%5C`. An error from a storage hop fails with `http` and its status, and the client refreshes no token for it.

`moved` gains `hint` and `base_url`. The hint says why the client stopped. When the redirect names the same API path at another address, `base_url` names the `baseUrl` to set, and so does the error message. `location` is now optional, because a browser hides it, and `status` is then 0. `Op.redirect` is gone.

What changes for existing callers:

- An `http` `baseUrl` that relies on the server's upgrade to `https` now fails with `moved`. Set `baseUrl` to the server's real `https` address. `data.base_url` names it.
- A `baseUrl` alias that redirects to the canonical host, or to another subpath, now fails with `moved`. Set `baseUrl` to the canonical address. `data.base_url` names it.
- In a browser, every redirect now fails with `moved`, even one within `baseUrl`, because the browser hides where it points. Set `baseUrl` to the server's real address.
- A write that gets a redirect now fails with `moved`, and the new address gets nothing.
- A download redirected to `http` on another host now fails with `moved`. A download redirected to `https` elsewhere arrives without credentials.
- To follow every redirect as before, pass a `fetch` that forces `redirect: "follow"`. That `fetch` sends the API key to any host a redirect names, and it may send a write twice.
