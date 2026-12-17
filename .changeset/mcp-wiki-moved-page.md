---
"@redmine-ts/mcp": minor
---

`wiki_get`, `wiki_get_version`, `wiki_delete` and `wiki_get_start_page` on a wiki title renamed, or moved to another project's wiki, with a redirect return an error of kind `moved`. Its message names the call that reaches the page, with its `project_id` and `wiki_page_title`, and `page` in the JSON holds both. This replaces `not_acceptable` or an `http` 422. `wiki_delete` deletes nothing there. `wiki_delete` reports every redirect as `moved`, also one to another scheme or host, so point `REDMINE_URL` at the address the server redirects to when that address is the server's real one. A proxy that ends TLS without `X-Forwarded-Proto` makes Redmine redirect to `http://`, where an API key travels in clear text. The three reads follow any redirect that is not a page move. In a browser a manual redirect is opaque, so a read there follows no redirect and fails with `http` and status 0. Other tools follow redirects as before.
