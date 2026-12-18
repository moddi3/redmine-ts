# Create and update records

This page covers creating and updating records, clearing fields, refusing an update over journals you have not read, and attaching and downloading files. The examples use a client `rm` made as in the [quickstart](../../packages/sdk/README.md#quickstart), and these imports:

```ts
import { readFile, writeFile } from "node:fs/promises";
import { createRedmine, RedmineError } from "@redmine-ts/sdk";
import type { CreateIssueInput } from "@redmine-ts/sdk";
```

## Create and update a record

`create` returns the new record. `update` returns nothing, because Redmine answers it with an empty body. `notes` on an issue update adds a journal entry. To attach files, put them in `uploads` on `issues.create`, `issues.update`, `news.create`, `news.update`, `wiki.update`, or `documents.create`:

```ts
const created = await rm.issues.create({
  project_id: "web",
  tracker_id: 1,
  subject: "Checkout fails on Safari 19",
  description: "The pay button does nothing after the address step.",
  uploads: [{ file: await readFile("trace.zip"), filename: "trace.zip" }],
});

await rm.issues.update({
  issue_id: created.id,
  priority_id: 4,
  notes: "Reproduced on 19.1, raising the priority.",
  uploads: [
    { file: await readFile("console.log"), filename: "console.log", content_type: "text/plain" },
  ],
});
```

`issues.create`, `projects.create`, `users.create`, `groups.create`, and `wiki.update` take `include`, as [`get` does](queries.md#get-one-record-with-related-data). The new record then carries those associations, and the result type marks them as present:

```ts
const filed = await rm.issues.create({
  project_id: "web",
  subject: "Coupon field rejects lowercase codes",
  uploads: [{ file: await readFile("form.png"), filename: "form.png" }],
  include: ["attachments"],
});
console.log(filed.attachments.map((attachment) => attachment.content_url));
```

## Clear a field

To clear a field on update, set it to `null`. Redmine up to 6.1.6 and 7.0.3 ignores a `null` `assigned_to_id` but clears the field for `""`, so the client sends `""` for that one field. For every other nullable field, the client sends `null` as is:

```ts
await rm.issues.update({ issue_id: created.id, assigned_to_id: null, due_date: null });
```

## Refuse an update over journals you have not read

Someone can comment on an issue, change its status, or reassign it between your read and your update. Redmine writes the update anyway. Pass `expect: { last_journal_id }` on `issues.update` or `issues.transition` to refuse it instead. `last_journal_id` is the id of the newest journal you read, or `0` when the issue had none. Catch the `conflict`, read what it lists, and decide again:

```ts
const read = await rm.issues.get({ issue_id: created.id, include: ["journals"] });
const seen = Math.max(0, ...read.journals.map((journal) => journal.id));
const fixed = { issue_id: created.id, status_id: 3, notes: "Fixed in 2.4.1." };
try {
  await rm.issues.update({ ...fixed, expect: { last_journal_id: seen } });
} catch (error) {
  if (!RedmineError.is(error, "conflict") || !("reason" in error.data)) {
    throw error;
  }
  for (const journal of error.data.journals) {
    console.log(`#${journal.id} ${journal.user.name}: ${journal.notes ?? ""}`);
  }
  // Decide again with these journals. A new update passes error.data.newest_journal_id as last_journal_id.
}
```

- With `expect`, the call first sends `GET issues/<id>.json?include=journals` with the same options as the update, `as` included, so it sees the journals that the user it writes as can see. It sends the update only when no visible journal has a higher id than `last_journal_id`, and when `last_journal_id` is `0` or the id of a visible journal of the issue. Otherwise it fails with `conflict`, and nothing is sent. [Handle errors](errors.md#refuse-a-write-over-journals-you-have-not-read) describes the error.
- The call checks `access`, the declared `version`, the input, and whether a `no-delete` client would refuse the update before it reads. A refused call sends nothing. `expect` itself never reaches Redmine.
- The client compares ids, never positions. Journal ids come from one sequence for every issue, with gaps, and Redmine lists journals newest first for a user who reads comments that way.
- `issues.transition` already reads the issue for its allowed statuses. With `expect`, that same read also asks for journals, so the call still sends one `GET`. It checks the journals before it compares statuses, so a stale `last_journal_id` refuses even a call that would send nothing, because the issue already has the status.
- Your own update adds a journal too, and `update` returns nothing. Read the journals again before another update with `expect`.
- Without `expect`, an update sends no extra request. The read costs one request. On an issue with 1,000 journals, it took about 80 to 90 ms and 312 KB, against about 9 ms without journals, on Redmine 6.1 and 7.0 in the contract-test containers.
- A journal can still land between the read and the update. The check narrows that window and does not close it.
- `journalsAfter(journals, lastJournalId)` makes the same comparison on journals you already read, with no request. It returns the journals above `lastJournalId` in ascending order, the highest id, and `refusal`, which is `"journals_since"`, `"journal_unknown"`, or `null` when an update may go ahead.

What the check sees is what Redmine's journals show:

- A change that leaves no journal goes unseen. A parent's dates and done ratio move with no journal when a child changes. Watcher changes and logged time add none either. Only the issue's `updated_on` moves, and the check does not read it.
- An edit to the notes of an existing journal keeps its id, so it goes unseen. A journal whose notes someone empties, and that has no other change, disappears from the list. A `last_journal_id` that named it then refuses as `journal_unknown`.
- A journal that this user cannot see does not refuse. Another user's private note is hidden from a user without the "View private notes" permission. A journal whose only change is a custom field that the user cannot see is hidden too. Private notes and a field change in one update make two journals, and such a user sees only the field change.
- Adding or removing a relation adds a journal to both issues, and rescheduling through `precedes` adds a date journal to the following issue. Deleting an attachment adds a journal. These all refuse an `expect` that predates them.

## Attach files

`file` takes a `Blob`, `Uint8Array`, `ArrayBuffer`, or `ReadableStream`. An entry also takes `filename` and, optionally, `content_type` and `description`. Redmine attaches files in two steps, and the call runs both. The call uploads each file to `uploads.json`, one at a time in list order, and then sends the record with a reference to each file. A reference from `attachments.upload` can go in the same list, and the client sends it to Redmine as is.

- Each file is one more request under the same `access`, `as`, retry, and `timeoutMs` rules, so a call with three files can take four timeouts.
- The client never retries a `ReadableStream`, because a stream can be read only once. Before it sends anything, the client also refuses some streams with `invalid_input`. It refuses a stream that is locked to a reader, that appears twice in the list, or that another upload already sent or is sending.
- Before the first request, the call checks `access` and the declared `version` for both steps, every file entry, and the record's own input. A call that fails these checks stores nothing.
- Before the first request, the call also refuses an entry that Redmine would not attach, with `invalid_input`. This check runs on a list of references alone too. The error names the entry, such as `uploads[1].description is 300 characters`.
  - Redmine skips an entry without a token, or with a blank one, and answers success.
  - Redmine answers 422 to a token that is not in the form `<id>.<hex digest>`, such as `12.9f86d081`.
  - Redmine attaches a file once. Two tokens with the same id name one file, and that includes `144.9f86` and `0144.9f86`.
  - Redmine drops a file whose `description` is over 255 characters and still answers success. Before it counts, Redmine strips NUL, tab, line breaks, vertical tab, form feed and spaces from both ends. It counts characters, not UTF-16 units, and so does the client. The contract tests check this drop on Redmine 6.1, 7.0 and 7.0 under a subpath.
  - The check leaves `filename` alone. Redmine also drops a file whose name it refuses, such as one over 255 characters or with an extension the server denies, and still answers success.
- `checkUploads(uploads)` runs the same checks without a request and returns the attachment id of each token, with `undefined` for a file entry. Call it when you send other requests before the write. Its second argument names an entry in the error.

## Retry a failed upload

When a call fails after its checks, `error.uploads` holds your entries in order, with each file that Redmine acknowledged replaced by its reference. To retry without sending those files again, pass `error.uploads` back as `uploads`:

```ts
const report: CreateIssueInput = {
  project_id: "web",
  subject: "Nightly build failed",
  uploads: [
    { file: await readFile("build.log"), filename: "build.log" },
    { file: await readFile("junit.xml"), filename: "junit.xml" },
  ],
};
try {
  await rm.issues.create(report);
} catch (error) {
  if (!RedmineError.is(error, "validation") || error.uploads === undefined) {
    throw error;
  }
  console.error(error.data.messages.join("\n")); // Severity cannot be blank
  await rm.issues.create({
    ...report,
    custom_fields: [{ id: 12, value: "S2" }],
    uploads: error.uploads,
  });
}
```

- The client deletes nothing after a failure. Redmine keeps an upload that no record took until an admin runs `rake redmine:attachments:prune`, which deletes unattached uploads older than a day. The official Docker image does not schedule that task.
- Redmine did not acknowledge an entry that still has `file`. If the upload's response was lost, Redmine may have stored the file anyway, and a retry uploads it again.
- `toJSON` and the enumerable properties leave `uploads` out, because a token lets any user who can edit a record attach the upload and read it.
- After a `timeout` or a `network` error, the record may have reached Redmine. Redmine then refuses a retry of an issue create or update with `validation`, because the retry's tokens are already attached. So Redmine does not add a second issue or note. `wiki.update` skips attached tokens and saves the page again. To make a retry fail with `conflict` after a later edit, pass `version`.
- Redmine attaches files on `issues.update` only for a user who may edit the issue or add notes to it. A role that can update without either, such as one that may edit only its own issues, gets 204 on another author's issue, and Redmine drops the files.

## Upload a file without a record

`attachments.upload` runs the first step alone and returns the reference. Use it when you want to keep the reference, or for `files.create`, which takes one `token` instead of `uploads`. `files.create` sends its `token` and `description` unchecked, because Redmine answers 404 when it does not attach the file. That covers a token it cannot read and a description over 255 characters, and the contract tests check both:

```ts
const release = await rm.attachments.upload({
  file: await readFile("app-2.4.0.zip"),
  filename: "app-2.4.0.zip",
  content_type: "application/zip",
});
await rm.files.create({ project_id: "web", token: release.token });
```

## Download attachments

To read files back, download them from the record's attachments:

```ts
const issue = await rm.issues.get({ issue_id: created.id, include: ["attachments"] });
for (const attachment of issue.attachments) {
  const file = await rm.attachments.download(attachment);
  await writeFile(file.filename, await file.bytes());
}
```

`download` takes any object with `id` and `filename` and builds the URL from `baseUrl`. It ignores the attachment's `content_url`. Behind a proxy, `content_url` can name another host, which would then receive your API key. The result has `filename`, `content_type`, `size`, a `body` stream that you can read once, and `bytes()`. `attachments.thumbnail` works the same way.
