---
"@redmine-ts/sdk": minor
---

The client no longer follows redirects. A redirect fails with the new error kind `moved`, whose `location` says where it points. A wiki title renamed with a redirect makes `wiki.get`, `wiki.getVersion`, `wiki.delete` and `wiki.getStartPage` fail with `moved`, and `data.title` holds the current title. Before, the reads failed with `not_acceptable` and the delete with an `http` 422, and neither named the current title. A delete by an old title is never sent again to the current title.
