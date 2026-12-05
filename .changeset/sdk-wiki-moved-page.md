---
"@redmine-ts/sdk": minor
---

A wiki title renamed, or moved to another project's wiki, with a redirect makes `wiki.get`, `wiki.getVersion`, `wiki.delete` and `wiki.getStartPage` fail with the new error kind `moved`. `data.page` holds the page's current `project_id` and `wiki_page_title`, and `data.location` says where the redirect points. These four calls do not follow a page move, so a delete by an old title is sent once and never repeated at the new address. `wiki.delete` reports every redirect as `moved`, also one to another scheme or host, so point `baseUrl` at the address the server redirects to. The three reads follow any redirect that is not a page move. Before, the reads failed with `not_acceptable` and the delete with an `http` 422, and neither named the page. Every other call follows redirects as before.
