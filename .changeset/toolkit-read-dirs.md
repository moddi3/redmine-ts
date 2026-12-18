---
"@redmine-ts/toolkit": minor
---

`localFiles(dir, { readDirs, moreReadDirs })` names more directories that `attachments_upload` reads by absolute path and never writes. `moreReadDirs` is called only for an absolute path outside the files directory and `readDirs`, so its list may change. The path rules of the files directory apply there too: symlinks are followed, and a path that resolves outside every allowed directory is refused with a message that lists them. `LocalFiles` gains an optional `readDirs`, and the description of `path` mentions the extra directories when it is set.
