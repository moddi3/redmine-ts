---
"@redmine-ts/toolkit": minor
---

The `textFormatting` option of `createRedmineTools` declares Redmine's Text formatting setting: `common_mark`, `textile`, or `none`. `instructions` then tell the model which syntax to write, and the description of `attachments_upload` shows images in that syntax alone. Another value throws a `TypeError`. Without the option, the tools stay the same. The main entry exports `TEXT_FORMATTINGS`, `checkTextFormatting`, and the `TextFormatting` type.
