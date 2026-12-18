---
"@redmine-ts/toolkit": minor
---

The new `issues_propose_update` tool takes an issue update by names and writes nothing. It returns the diff, the person picked for each user field, the refusals, and the ids that `issues_update` takes. Every access mode lists it.

- The status, tracker, priority, target version, category, and custom field values match by name. An exact name is taken, and so is the only partial match. Several matches are refused with every candidate. A name with no match is refused with the valid names.
- People match among the project's members, and locked users are skipped. An exact full name or login is taken when it names one member. Several matches are refused with each candidate's id, name, and login. The assignee and user custom fields also take a user id.
- `"me"` is the key's user. It is refused when that user is not a member. In a project of more than 500 members, it is taken with `more_members: true`, and Redmine checks the membership on the write.
- A key without admin rights reads logins only in projects of up to 25 members. An admin key reads up to 500 users that match. When the logins could not all be read, a one-word name is refused with kind `login_unchecked`, because it may be another member's login. The refusal lists the members whose name matches, with their ids. A candidate whose own login is the name is taken.
- A status outside the issue's workflow is refused with the allowed statuses.
- Two names for the same custom field are refused.
- With an admin key, custom field values match against the field definitions. With another key, field names come from the issue and values pass as given. `custom_fields_from` says which ran.

The new `@redmine-ts/toolkit/workflows` entry exports `resolveIssueUpdate` and `createLookups`, with no zod. The entry is experimental.
