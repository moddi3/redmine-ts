# Handle errors

Every failure is a `RedmineError`. This page shows how to tell failures apart, how to recover from a stale edit, and what an error holds. The examples use a client `rm` made as in the [quickstart](../../packages/sdk/README.md#quickstart), and this import:

```ts
import { createRedmine, RedmineError } from "@redmine-ts/sdk";
```

## Tell failures apart

`error.data` is a union keyed by `kind`, and `RedmineError.is(error, kind)` narrows it:

```ts
try {
  await rm.issues.update({ issue_id: 42, subject: "" });
} catch (error) {
  if (RedmineError.is(error, "validation")) {
    console.error(error.data.messages.join("\n"));
  } else if (RedmineError.is(error, "not_found")) {
    console.error(`Issue 42 is gone or hidden from this user (request ${error.request_id})`);
  } else {
    throw error;
  }
}
```

`RedmineError.is(error)` without a kind tells whether `error` is a `RedmineError` at all. Both forms recognise an error from another copy of `@redmine-ts/sdk`, such as one that another package installs for itself. `instanceof RedmineError` does not, so use `RedmineError.is` when the error may come from another package. An error from release 0.10.0 or earlier is recognised only by its own copy. When your `fetch` throws a `RedmineError`, from this copy or another one, the client does not wrap it as a `network` error.

## Resolve a stale edit

A stale edit is a `conflict`. When you update a wiki page, pass the `version` you read. If someone saved the page after your read, the update fails, and the page keeps the other edit:

```ts
try {
  await rm.wiki.update({
    project_id: "web",
    wiki_page_title: "Runbook",
    text: "Restart the worker first.",
    version: 7,
  });
} catch (error) {
  if (!RedmineError.is(error, "conflict")) {
    throw error;
  }
  const latest = await rm.wiki.get({ project_id: "web", wiki_page_title: "Runbook" });
  console.error(`Someone saved version ${latest.version} first, merge your change into it`);
}
```

An issue carries a `lock_version` that Redmine checks. The API never returns it, so most callers never send one. If you pass it through `rm.request`, a stale value is a `conflict` with `data.status` 422. Any other 422 with no messages stays `validation`.

## Find a moved wiki page

When someone renames a wiki page or moves it to another project's wiki and keeps a redirect, Redmine answers a request for the old title with a 302. `wiki.get`, `wiki.getVersion`, `wiki.delete`, and `wiki.getStartPage` then fail with `moved`. `data.page` holds the `project_id` and `wiki_page_title` of the page that the redirect names. Call again with them:

```ts
try {
  await rm.wiki.get({ project_id: "web", wiki_page_title: "Runbook" });
} catch (error) {
  if (!RedmineError.is(error, "moved") || error.data.page === undefined) {
    throw error;
  }
  const current = await rm.wiki.get(error.data.page);
  console.log(`Runbook is now ${current.title}`);
}
```

`data.page.project_id` is the project identifier from the redirect, also when the request gave a numeric id. The client sets `data.page` only when the redirect points at a wiki page under `baseUrl` whose title Redmine could have. A Redmine title holds no `.`, `,`, `/`, `?`, `;`, `|`, `:`, space, tab, or line break. Other Unicode spaces, such as U+00A0 and U+3000, stay in a title and give `data.page`. A redirect with a missing or empty `Location` fails with `http`.

These four calls do not follow a page move. Followed, `fetch` would send the `DELETE` again at the new address, with the API key header. So a delete by an old title deletes nothing, and you decide whether to delete by the current title. The client does not retry a read at the current title on its own either, because the caller asked for a title that is no longer the page's. Redmine 6.1 and 7.0 send this 302 for a renamed page, for a page moved to another project, and for a start page that points to either, with and without a subpath. The contract tests check a moved start page and the first two in CI. A start page that points to a renamed title was checked by hand on 2026-12-04.

A redirect that names no page, such as one from `http` to `https` or to another host, is not a page move. `wiki.get`, `wiki.getVersion`, and `wiki.getStartPage` then send the request once more and let `fetch` follow the redirect, as every other call does. In a browser a manual redirect is opaque, so a read there follows no redirect and fails with `http` and status 0. `wiki.delete` follows no redirect at all. It fails with `moved` without `data.page`, and only the one request reaches the server. Point `baseUrl` at the address the server redirects to only when that address is the server's real one. A proxy that ends TLS without `X-Forwarded-Proto` makes Redmine redirect to an `http://` address, and an API key sent there travels in clear text.

`wiki.update` by an old title gets no redirect. Redmine 6.1 and 7.0 answer 204 and write the text to the renamed page, checked by hand on 2026-12-04. Every call other than the four above leaves redirects to `fetch`, which follows them. [Issue #180](https://github.com/moddi3/redmine-ts/issues/180) tracks how those calls should handle a redirect.

## Error kinds

| `kind`                   | Cause                                                                                                                                                                                                                                                                                                                                     |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `validation`             | 422. `data.messages` are in the API user's language. Show them, and do not match on them.                                                                                                                                                                                                                                                 |
| `conflict`               | A stale edit. 409 for a wiki `version`, or a 422 with no messages when the request carried `lock_version`. Re-read and merge.                                                                                                                                                                                                             |
| `unauthorized`           | 401.                                                                                                                                                                                                                                                                                                                                      |
| `forbidden`              | 403. A disabled REST API also answers 403.                                                                                                                                                                                                                                                                                                |
| `not_found`              | 404. `data.hint` explains a likely cause when the client knows one.                                                                                                                                                                                                                                                                       |
| `switch_user_rejected`   | `data.reason` is `"not_admin"`. The key is not an admin's, so the client sent nothing. See [Act as another user](configuration.md#act-as-another-user).                                                                                                                                                                                   |
| `switch_user_rejected`   | `data.reason` is `"rejected_by_server"`. Redmine answered 412 because the login is unknown or inactive.                                                                                                                                                                                                                                   |
| `not_acceptable`         | 406.                                                                                                                                                                                                                                                                                                                                      |
| `moved`                  | A page move from `wiki.get`, `wiki.getVersion`, `wiki.delete`, or `wiki.getStartPage`, or any redirect from `wiki.delete`. `data.location` is where it points. For a renamed or moved wiki page, `data.page` names the project and title it has now. Other calls follow redirects. See [Find a moved wiki page](#find-a-moved-wiki-page). |
| `http`                   | Any other status. `data.body` holds up to 2 KiB of the response.                                                                                                                                                                                                                                                                          |
| `protocol`               | The response does not match the operation, such as a body that is not JSON or a page that repeats. `data.hint` names the cause.                                                                                                                                                                                                           |
| `network`                | `fetch` threw. `cause` holds the error.                                                                                                                                                                                                                                                                                                   |
| `credentials`            | A bearer `token()` threw or rejected. `cause` holds the error. That request was not sent, and the client does not retry it.                                                                                                                                                                                                               |
| `timeout`                | An attempt ran longer than `timeoutMs`.                                                                                                                                                                                                                                                                                                   |
| `aborted`                | Your `signal` aborted the call.                                                                                                                                                                                                                                                                                                           |
| `unsupported_version`    | The declared `version` lacks the operation. The client sent nothing.                                                                                                                                                                                                                                                                      |
| `access_denied`          | `data.access` refuses the HTTP method in `data.method`, or an update that deletes what `data.deletes` says. Nothing changed.                                                                                                                                                                                                              |
| `invalid_input`          | Bad config, an unknown filter, or conflicting paging options. The client sent nothing.                                                                                                                                                                                                                                                    |
| `transition_not_allowed` | `issues.transition` asked for a status the workflow does not allow.                                                                                                                                                                                                                                                                       |

## What an error holds

Errors and `onEvent` events never contain credentials. `JSON.stringify(error)` gives `name`, `message`, `op`, `request_id`, and the `data` fields, and leaves out `cause`.
