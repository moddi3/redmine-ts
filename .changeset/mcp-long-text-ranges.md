---
"@redmine-ts/mcp": minor
---

Long text in one record is cut into ranges that fit the result budget: wiki page text in the wiki page tools as `text_range`, the description and kept notes in `issues_get` as `description_range` and `notes_range`, and the notes of a journal in `full` in `issue_context` as `notes_range`. Each range holds `{offset, next_offset, total_length, remaining, uri, hash}` and comes with a `resource_link` to the whole text. `issues_get` and the wiki page tools return the first range, and `text_read` pages the rest. `REDMINE_MCP_TOOLS`, `--tools` and the `tools` option list `text_read` whenever the tools they keep include `issues_get`, `issue_context` or a wiki page tool. The server lists the resource templates `redmine://projects/{project_id}/wiki/{title}{?version}`, `redmine://issues/{issue_id}/description` and `redmine://issues/{issue_id}/journals/{journal_id}/notes`, and a read returns the whole text.
