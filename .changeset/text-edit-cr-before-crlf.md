---
"@redmine-ts/toolkit": patch
---

`text_edit` now reads a carriage return before a CRLF as part of that line break. Text with `\r\r\n` used to keep a CRLF after the conversion to LF, so an `old` with LF did not match there. That text now comes back with LF, an `old` with LF matches it, and `text_edit` writes that line break as one CRLF. A lone carriage return stays as it is.
