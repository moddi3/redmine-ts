---
"@redmine-ts/sdk": patch
---

`RedmineError.is` now recognises an error from another copy of `@redmine-ts/sdk`, and `instanceof RedmineError` still does not. Two copies load when two packages resolve the SDK to different installs. `RedmineError.is(error)` without a kind tells whether a value is a `RedmineError` at all. An error from an earlier release is recognised only by its own copy, as before. When a custom `fetch` throws a `RedmineError` of another copy, the client now rejects with that error unchanged, as it does for its own copy, and no longer wraps it as a `network` error.
