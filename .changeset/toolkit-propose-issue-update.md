---
"@redmine-ts/toolkit": minor
---

The new `issues_propose_update` tool takes an issue update by names and writes nothing. It returns the diff, the person picked for each user field, the refusals, and the ids that `issues_update` takes. Every access mode lists it.

- The status, tracker, priority, target version, category, and custom field values match by name. An exact name is taken, and so is the only partial match. Several matches are refused with every candidate. A name with no match is refused with the valid names.
- People match among the project's members. An exact full name or login is taken when it names one member, and `"me"` is the key's user. Several matches are refused with each candidate's name and login. A key without admin rights checks logins only in projects of up to 25 members, and `logins_checked: false` says when it skipped them.
- A status outside the issue's workflow is refused with the allowed statuses.
- Two names for the same custom field are refused.
- With an admin key, custom field values match against the field definitions. With another key, field names come from the issue and values pass as given. `custom_fields_from` says which ran.

The new `@redmine-ts/toolkit/workflows` entry exports `resolveIssueUpdate` and `createLookups`, with no zod. The entry is experimental.
