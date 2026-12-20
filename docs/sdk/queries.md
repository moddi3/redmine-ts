# Read data

This page covers getting a record, filtering lists, and walking pages. The examples use a client `rm` made as in the [quickstart](../../packages/sdk/README.md#quickstart). [Call shape](reference.md#call-shape) explains how every method takes its input.

## Get one record with related data

`include` asks Redmine to embed related data. The included properties become required in the result type:

```ts
const issue = await rm.issues.get({ issue_id: 42, include: ["journals"] });
console.log(issue.subject, `${issue.journals.length} journal entries`);
```

Without `include: ["journals"]`, `issue.journals` may be `undefined`, so the second line does not compile. Redmine omits some included keys, such as `relations` and `children`, when they are empty. Those keys stay optional.

### Journals come oldest first

The client returns an issue's `journals` and `changesets`, and a news item's `comments`, oldest first for every API key. Redmine sends these lists newest first when the key's user sets **Display comments** to **In reverse chronological order** in **My account**. The client's order does not follow that setting. The REST API does not send the setting, so the client reads the order from the list itself. It reverses a list whose first entry is later than its last, and puts news comments, which come without dates, in `id` order. To show newest first in a UI, reverse the list. To keep Redmine's order, pass `normalize: false` to `createRedmine`. `normalize: false` also turns off the client's other response fixes, such as `hours` sent as `"8/1"`.

```ts
const asSent = createRedmine({
  baseUrl: "https://tracker.example.com/redmine",
  auth: { apiKey: process.env.REDMINE_API_KEY! },
  normalize: false,
});
const issue = await asSent.issues.get({ issue_id: 42, include: ["journals"] });
console.log(issue.journals.map((journal) => journal.id));
```

## Filter lists with `where`

List operations take filters under `where`. The keys are Redmine's filter parameter names, and a custom field's key is `cf_<id>`. A value or an array of values means "equals". An object picks another operator:

```ts
import { createRedmine } from "@redmine-ts/sdk";
import type { GetIssuesWhere } from "@redmine-ts/sdk";

const untriaged: GetIssuesWhere = {
  project_id: "web", // project_id=web
  status_id: "open", // status_id=o
  tracker_id: { not: 3 }, // tracker_id=!3
  assigned_to_id: { none: true }, // assigned_to_id=!*
  done_ratio: { between: [0, 50] }, // done_ratio=><0|50
  subject: { contains: "crash" }, // subject=~crash
  cf_12: ["S1", "S2"], // cf_12=S1|S2
  created_on: { raw: "<t-30" }, // created_on=<t-30, older than 30 days
};
```

The operators are `not`, `gte`, `lte`, `between`, `contains`, `not_contains`, `starts_with`, `ends_with`, `any`, and `none`. Each field accepts only the operators the spec documents for it, so `status_id: { contains: "x" }` does not compile. Redmine ignores an unknown filter and returns every row. So when a key is unknown or an operator is undocumented, the client throws `invalid_input` before any request. A value with a line feed is `invalid_input` too, in every form and in `{ raw }`. Redmine reads a line of such a value that starts with an operator as that operator and the rest of that line alone. A carriage return alone stays within the line, so the client sends it. `{ raw }` sends its string as is, for relative dates and for operators the object form does not cover. The exception is a custom field's `{ raw }` when `project_id` is anything but one id or identifier, as [Filter by several projects](#filter-by-several-projects) explains.

### Match one of several values

The client sends an array as `a|b`, which Redmine splits for most filters. A few id filters read only the first value and split it on commas. They are `issue_id`, `parent_id`, `child_id`, `done_ratio`, every relation filter, such as `relates` and `blocks`, and `issue.parent_id` on time entries. For those filters, the client sends `a,b`. The input is the same array either way, so this call returns both issues:

```ts
const pair = await rm.issues.list({ where: { issue_id: [4, 9], status_id: "any" } }).all();
console.log(pair.map((issue) => issue.id));
```

### Filter by several projects

Redmine reads `project_id` as the one project that scopes the request, and it answers 404 to `project_id=1|2`. So when `project_id` is anything but one id or identifier, the client sends the whole `where` in Redmine's long form. Examples are a list of two or more ids, `{ not }`, and `"mine"`. The ids `1` and `2`, for example, become `f[]=project_id&op[project_id]==&v[project_id][]=1&v[project_id][]=2`.

In the long form, Redmine reads a standard filter's value the way it reads the short form. A custom field in the long form takes an object condition or a plain value. Its `{ raw }` is `invalid_input` there, and so is a plain value that starts with `<`, `>`, `!`, `*`, `~`, `^`, or `$`. Redmine reads those values by the field's format, which the client does not know.

The shape of `project_id` also decides whether subprojects match. One id or identifier, alone or as a one-element list, includes the issues of subprojects. A list of two or more ids does not. `{ not: id }` excludes only that project, not its subprojects. In a list of two or more, and under `{ not }`, `project_id` takes only ids, so an identifier there is `invalid_input`.

```ts
const twoProjects = await rm.issues.list({ where: { project_id: [1, 2] } }).count();
console.log(`${twoProjects} open issues in projects 1 and 2, not counting their subprojects`);
```

### Filters that need one project

Redmine drops some filters without an error and returns a wider list, so the client refuses them with `invalid_input` on every request. `category_id` and `subproject_id`, and `issue.category_id` on time entries, need one `project_id`, because Redmine offers them only inside one project. Next to a `query_id`, `where` may hold only one `project_id`, on the issue and time entry lists that have that filter, because Redmine runs the saved query's own filters. On time entries, Redmine also ignores `from` and `to` next to a `query_id`, so the client refuses them there. Keyset paging bounds each page with an `issue_id` filter, so the client refuses `paging: "keyset"` next to a `query_id` too. `sort` and `include` still work next to a `query_id`.

### Include closed issues

Without `status_id`, Redmine's issue list returns only open issues. To include closed issues, pass `status_id: "any"`. The words `"open"`, `"closed"`, and `"any"` are Redmine's status operators, so each one stands alone. `{ not: "closed" }` means open, and a word in a list with status ids is `invalid_input`.

```ts
const allStatuses = await rm.issues
  .list({ where: { project_id: "web", status_id: "any" } })
  .count();
console.log(`${allStatuses} issues in web, open and closed`);
```

### Search the issue tree

On an id filter that takes `contains`, the value is an id, and the filter searches the issue tree. `parent_id: { contains: 42 }` returns every issue below #42. `child_id: { contains: 42 }` returns every issue above #42. On time entries, `issue_id: { contains: 42 }` returns the entries of #42 and its subtasks.

```ts
const belowEpic = await rm.issues.list({ where: { parent_id: { contains: 42 } } }).all();
console.log(`${belowEpic.length} open issues below #42`);
```

## Walk pages

`list` returns a `Listing`. Creating a `Listing` sends nothing, and a `Listing` is not a promise. Iterate it, or call one of its methods:

```ts
const open = rm.issues.list({ where: { project_id: "web", status_id: "open" } });
console.log(`${await open.count()} open issues`);

const first = await open.page({ limit: 25 });
console.log(`showing ${first.items.length} of ${first.total_count}`);

const statuses = await rm.issueStatuses.list().all();
console.log(statuses.map((status) => status.name));

const recent = await rm.issues
  .list({ where: { updated_on: { gte: "2026-10-01" } }, sort: "updated_on:desc" })
  .all({ max: 500 });
console.log(`${recent.length} issues updated this month`);

for await (const issue of rm.issues.list({ paging: "keyset", pageSize: 100 })) {
  console.log(issue.id, issue.updated_on);
}

for await (const page of rm.timeEntries.list({ from: "2026-10-01", to: "2026-10-31" }).pages()) {
  console.log(`offset ${page.offset}: ${page.items.length} entries`);
}
```

- `for await` walks every page. `pageSize` sets the number of items per request. The default is 100, which is Redmine's default maximum.
- `page({ offset, limit })` fetches one page. It takes only a whole `offset` from 0 and a whole `limit` from 1. Its `total_count` is `undefined` for lists Redmine does not page, such as `issueStatuses.list()`.
- `count()` sends one request with `limit=1` and returns `total_count`. For a list Redmine does not page, it returns the number of items in the answer, which is the whole list.
- `all({ max })` collects every item into an array. If the list has more than `max` items, `all` throws `protocol` with reason `page_cap` instead of returning a truncated list.
- `pages()` yields whole pages.
- `paging: "keyset"` on `issues.list` walks by ascending id, so issues created or deleted during the walk do not shift the pages. You cannot combine keyset paging with `sort` or `query_id`.

When the server ignores `offset` or repeats a page, the walk stops with a `protocol` error instead of looping or skipping items.
