---
"@redmine-ts/toolkit": minor
---

The new `issues_apply_update` tool writes an issue update given by names. It takes the input of `issues_propose_update` and resolves every name the same way. The `no-delete` and `full` modes list it.

- When any name is refused, it writes nothing and returns an error result that lists every refused name with its candidates or allowed values.
- Otherwise it sends one update with the resolved ids, `subject` and `notes`, and returns the diff, the picks, and the journal that holds the notes.
- After the write, it reads the issue back. A change Redmine saved without applying, such as a status the workflow dropped, moves from `diff` to `not_applied`, and `message` names it. Notes that no new journal of the key's user holds, as when the key's role may not add notes, go to `not_applied` too.
- `ok` is `false` when Redmine answered success but applied none of the update.
- Notes that are only whitespace are not sent.
- A 422 from Redmine comes back with Redmine's messages, as for the other write tools.
