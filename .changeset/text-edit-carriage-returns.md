---
"@redmine-ts/toolkit": patch
---

`text_edit` now reads every carriage return as a line break, as Redmine reads it. A CRLF is one line break. A carriage return alone, or before a CRLF, is one line break of its own. An `old` with LF matches at each of these line breaks. A text without CRLF is written back with LF in place of each lone carriage return.
