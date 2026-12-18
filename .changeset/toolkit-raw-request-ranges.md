---
"@redmine-ts/toolkit": minor
---

`raw_request` returns a response over the result budget as a range of its compact JSON and pages a `GET` response with the new `response_offset` and `response_hash` inputs.

- The result over the budget is `{status, response_text, response_range, message}`. `response_range` holds `{offset, next_offset, total_length, remaining, uri, hash}`, cut as the other range fields are, and its `uri` is always `null`. For the next range, send the same `GET` again with `response_offset` set to `next_offset` and `response_hash` set to `hash`. The server sends the `GET` again on every call.
- With `response_hash`, a response that changed since is refused with kind `text_changed`.
- `response_offset` or `response_hash` on a `POST`, `PUT`, `PATCH` or `DELETE` is refused with kind `invalid_input` before anything is sent. A write response over the budget still comes cut, and its message says that the rest cannot be read again.
- Breaking: the result no longer carries `truncated` or `bytes`. `response_range.remaining` above 0 says that the response was cut, and `total_length` counts UTF-16 code units, not bytes.
