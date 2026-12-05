---
"@redmine-ts/sdk": minor
---

A wiki title renamed, or moved to another project's wiki, with a redirect makes `wiki.get`, `wiki.getVersion`, `wiki.delete` and `wiki.getStartPage` fail with the new error kind `moved`. `data.page` holds the page's current `project_id` and `wiki_page_title`, and `data.location` says where the redirect points. These four calls do not follow the redirect, so a delete by an old title is sent once and never repeated at the new address. Before, the reads failed with `not_acceptable` and the delete with an `http` 422, and neither named the page. Every other call follows redirects as before.
