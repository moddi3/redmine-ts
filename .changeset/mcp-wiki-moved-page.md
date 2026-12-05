---
"@redmine-ts/mcp": minor
---

`wiki_get`, `wiki_get_version`, `wiki_delete` and `wiki_get_start_page` on a wiki title renamed, or moved to another project's wiki, with a redirect return an error of kind `moved`. Its message names the call that reaches the page, with its `project_id` and `wiki_page_title`, and `page` in the JSON holds both. This replaces `not_acceptable` or an `http` 422. `wiki_delete` deletes nothing there. `wiki_delete` reports every redirect as `moved`, also one to another scheme or host, so point `REDMINE_URL` at the address the server redirects to. The three reads follow any redirect that is not a page move. Other tools follow redirects as before.
