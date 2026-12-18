---
"@redmine-ts/toolkit": patch
---

A message that refuses a file over a limit rounds the file's size up and the limit down, so the size always reads above the limit. A tool description that states a limit rounds it down, so it never states more than is accepted.
