---
"@redmine-ts/mcp": minor
---

`raw_request` returns a response over the result budget as `response_text` with `response_range`, and pages a `GET` response with the new `response_offset` and `response_hash` inputs. `response_range.uri` is always `null`, so the rest comes from `raw_request`, not `text_read`. A write response over the budget still comes cut, and `response_offset` or `response_hash` on a write is refused before anything is sent. Breaking: the result no longer carries `truncated` or `bytes`.
