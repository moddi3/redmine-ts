# Use the Redmine tools in your own agent

`createRedmineTools` from `@redmine-ts/toolkit` gives your program the tools of the Redmine MCP server when the program registers tools itself, as an agent loop or an AI framework does. It returns the definitions of the tools that the server lists, the server's instructions, a `call` function that runs a tool as the server does, and `readIssue`, which reads an issue as Markdown. `@redmine-ts/mcp` builds its server on the same function, so both give the same tools and the same results.

Use [`createRedmineMcpServer` or the CLI](../mcp/embedding.md) when your client speaks MCP. Use `createRedmineTools` when you map the tools to your own tool layer, such as the Vercel AI SDK or OpenAI function calls. The package ships no adapter for either, and it imports nothing from the MCP SDK.

## Register and call the tools

`createRedmineTools(config, options)` takes the Redmine config of [`createRedmine`](../sdk/configuration.md) and the options that [`createRedmineMcpServer`](../mcp/embedding.md#serve-one-user-over-any-transport) lists. `access` and `version` choose the tools, `tools` keeps only the [groups and tools](../mcp/tools.md#choose-tools-by-group) it names, plus `text_read` beside a tool that returns ranges, and `admin: false` leaves out the tools that need an admin key. The tools keep the client's `normalize` on, whatever the config says, because they rely on the SDK's response fixes. Building the tools sends no request to Redmine. This program marks each tool that writes for a person to approve, and calls one tool:

```ts
import { createRedmineTools } from "@redmine-ts/toolkit";

const redmine = createRedmineTools(
  {
    baseUrl: "https://tracker.example.com",
    auth: { apiKey: process.env.REDMINE_API_KEY! },
    version: "7.0",
    access: "no-delete",
  },
  { admin: false },
);

const definitions = redmine.tools.map((tool) => ({
  name: tool.name,
  description: tool.description,
  parameters: tool.inputSchema,
  needsApproval: tool.tier !== "read",
}));

const result = await redmine.call("issues_list", { where: { status_id: "open" }, limit: 5 });
if (result.isError) {
  console.error(result.content);
} else {
  console.log(definitions.length, result.structuredContent);
}
```

Give the model `redmine.instructions` as well, in the system prompt or wherever your framework puts guidance on tools. The instructions say how to page lists, filter with `where`, and map names to ids.

## What a definition holds

Each entry of `tools` holds the fields of an MCP tool definition without `_meta`, two fields that describe how a client should treat the tool, and a `tier`:

| Field            | What it holds                                                                                                                                                                                                                                                                                                                   |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`           | The tool's name, such as `issues_list`. Pass it to `call`.                                                                                                                                                                                                                                                                      |
| `title`          | A short title for a person.                                                                                                                                                                                                                                                                                                     |
| `description`    | What the tool does and what it returns, written for the model.                                                                                                                                                                                                                                                                  |
| `inputSchema`    | The JSON Schema of the arguments, draft 2020-12.                                                                                                                                                                                                                                                                                |
| `outputSchema`   | The JSON Schema of `structuredContent` in a result that succeeds.                                                                                                                                                                                                                                                               |
| `annotations`    | `title`, `readOnlyHint`, `destructiveHint`, `idempotentHint`, and `openWorldHint`, as [Generated tools](../mcp/tools.md#generated-tools) sets them.                                                                                                                                                                             |
| `alwaysLoad`     | `true` on `issue_context` and `reference_data`, the tools that a client which loads tools on demand should load upfront. Absent on the other tools. The MCP server lists it as `_meta["anthropic/alwaysLoad"]`, so Claude Code [loads them upfront](../mcp/clients.md#choose-which-tools-claude-code-loads-upfront).            |
| `maxResultChars` | On the tools that the [result budget](../mcp/tools.md#result-size) cuts, the most characters that a result of the tool holds: the budget plus 1,000 for the warning about text written by Redmine users. Absent on the other tools. The MCP server lists it as `_meta["anthropic/maxResultSizeChars"]` when it is above 50,000. |
| `tier`           | `read`, `write`, or `delete`. The [access mode](../mcp/tools.md#access-modes) lists the tiers it allows: all three in `full`, `read` and `write` in `no-delete`, and `read` in `read-only`.                                                                                                                                     |

The MCP server leaves `alwaysLoad`, `maxResultChars`, and `tier` out of `tools/list`, and adds the `_meta` keys that the table names.

The schemas are read-only. Every result of `createRedmineTools` shares the schemas of the generated tools. Results with the same access mode, files directory, and `textFormatting` share the schemas of the workflow tools, which come from a cache of 8 entries. Copy a schema before you change it.

A definition leaves out the Redmine versions that a tool supports and whether it needs an admin key, because `tools` already applies `version` and `admin`. When `admin` is unknown, the description of a tool that needs an admin key says "Needs an admin key".

## What `call` returns

`call(name, args)` returns the result that the MCP server returns for `tools/call`, with the shape of MCP's `CallToolResult`. A result that succeeds holds `structuredContent` and its JSON as the last text block. A resource link to each whole text that the result [cut into a range](../mcp/tools.md#read-long-text-in-ranges) follows that block. A failure holds `isError: true` and a message, and then the error as JSON in a second text block, as [Errors](../mcp/tools.md#errors) describes. A response from Redmine that does not match the tool's `outputSchema` gives the message alone. `call` also does the rest of what the server does around a tool:

- It checks `args` against the input schema and returns an `invalid_input` failure before it sends anything. `args` of `null`, a string, a number, a boolean or an array gets that failure too. Leaving `args` out passes `{}`. When the input schema refuses extra keys, `call` refuses a key that the tool does not take before it reads its value. `call` treats a key whose value is `undefined` as left out, at any depth. An `undefined` array item or a hole stays as it is, and the validator or the SDK refuses it. The tool gets `args` itself. It gets a copy only when the validator refused `args` as given. The copy leaves out the `undefined` keys inside the objects that the schema describes. A value that the validator cannot check, such as a `BigInt` on Cloudflare Workers, gets the `invalid_input` failure too. So does a value whose read throws.
- It hides API keys in the result, as [API keys](../mcp/security.md#api-keys) describes.
- It cuts the result to the [result budget](../mcp/tools.md#result-size).
- It puts the warning about text written by Redmine users first in a result that holds such text.

The package checks inputs with the same JSON Schema validator as the MCP SDK, so a refusal reads the same. On Node and Bun that validator is Ajv. On Cloudflare Workers and in browsers, where Ajv cannot compile code, it is `@cfworker/json-schema`, which the package picks through the `workerd` and `browser` conditions of its `#validator` import.

`call` runs any tool of the package, listed or not. A tool that the access mode hides comes back refused before it runs, with kind `access_denied`, the mode and the method of the tool's write, and nothing is sent. So does a tool that `tools` leaves out, with `kind` `not_listed`, the tool and its group in the error's JSON. A tool that needs an admin key answers Redmine's 403 to another key. Redmine answers 401 outside its API even to valid credentials, so a `raw_request` 401 on such a path has `outside_api: true` in its JSON.

`call(name, args, { signal })` rejects with the signal's reason in place of a result when `signal` aborts before or during the call. It rejects once the step in progress settles. The call aborts its requests to Redmine and sends no more, so a request settles at once. The abort does not stop a step in your own code. An `open()`, `bytes()` or `save()` of your `LocalFiles` that never settles keeps the call pending. When `open()` or `bytes()` never settles, no upload reaches Redmine. A write that Redmine took before the abort stays, although the call rejects, as [Cancel a call](../mcp/tools.md#cancel-a-call) describes. The tools share the cached lists of statuses, trackers, priorities, time entry activities and custom fields, and the key's own user. An aborted call stops waiting for such a list, and the request for it stops only when no other call waits for it. `readIssue` takes no signal.

`call` throws an `UnknownToolError` for a name that is not a tool of the package, because only a bug in your program sends such a name. The error is a `TypeError` with the message `Unknown tool: <name>` and the name in its `tool` field. `UnknownToolError.is(error)` recognises it even when two copies of the package are installed, where `instanceof` fails. The MCP server answers that name with an `InvalidParams` protocol error.

## Read an issue as Markdown

`readIssue(id)` returns the Markdown that the MCP server serves as the [`redmine://issues/{id}` resource](../mcp/workflow-tools.md#read-an-issue-as-a-resource). A long description or note in it comes cut to an overview of an eighth of `maxResultBytes`, with a line that names the `text_read` call for the rest. It reads the issue with the client and the name lookups that the tools use, so it hides API keys in the text and shares their cache. When Redmine refuses the read, `readIssue` rejects with a `RedmineError` that keeps the client's message and hides API keys in its message, `op`, data and `request_id`, as tool results do. It has no `cause`. A missing issue rejects with kind `not_found`, and an issue the key cannot see with kind `forbidden`.

## Read the whole text behind a link

`readText(uri)` returns `{ text, mimeType }` for the whole text that a resource link or a `<field>_range.uri` names, such as `redmine://issues/123/description`. `TEXT_TEMPLATES` lists the URI templates it reads, with the name, title, description and MIME type that the MCP server lists for each, and `mimeType` is the one its template lists. It returns `undefined` for another URI. An attachment that is not text, or one over 5 MiB, rejects with kind `invalid_input`, and one over 5 MiB is never downloaded. It rejects as `readIssue` does, and a journal the issue does not have, or one the key cannot see, rejects with kind `not_found`.

## Give the tools a files directory

Pass `files` to let `attachments_upload` read a local `path` and to offer `attachments_save`. Build it with `localFiles` from the Node-only `@redmine-ts/toolkit/node` entry: `createRedmineTools(config, { files: localFiles("/srv/redmine-files") })`. `localFiles` resolves the directory's symlinks once and throws if the directory does not exist. Its second argument, `{ readDirs, moreReadDirs }`, names more directories that `attachments_upload` may read by absolute path and never writes, such as `localFiles(dir, { readDirs: ["/home/me/project"] })`. `moreReadDirs` is an async function that returns more of them. It is called only for an absolute path outside the files directory and `readDirs`, so its list may change between reads and a slow answer delays no other path. A listed directory that does not exist is skipped. With either option, the description of `path` says that an absolute path may name a file in a directory the server may read from. The main entry never imports file system code, so tools without `files` cannot touch local files. Let only trusted users write in the directory.

## Hand out upload links

Pass `uploadLinks` to list `attachments_upload_link`. It is an object with `maxBytes`, the most bytes one link accepts, and `create(files)`, which takes the `{filename, content_type, description}` of every file in one call and returns one `{filename, url, expiresAt}` for each, in order, with `expiresAt` in seconds since the epoch. A `create` that cannot make every link should make none and reject. The tool returns the links, and the description of `attachments_upload` points to it. Serving the URLs is the host's job. `createRedmineMcpHandler` in `@redmine-ts/mcp` builds one for each request, as [Upload links](../mcp/http-server.md#upload-links) describes. A `create` that rejects with an error other than a `RedmineError` makes the tool return an error result of kind `upload_link_failed`.

## Name the text format

Pass `textFormatting` with Redmine's Text formatting setting, `common_mark`, `textile`, or `none`, when you know it. The REST API does not report it. `instructions` then tell the model which syntax to write, and the description of `attachments_upload` shows images in that syntax alone. Without it, `instructions` name no format, and `attachments_upload` tells the model to copy the syntax of the issue's text. [Name the text format](../mcp/workflow-tools.md#name-the-text-format) shows what each value changes.

## Turn on typed plugin support

Pass `plugins` with the Redmine plugins your instance has. The default is none. `plugins: ["checklists"]`, for RedmineUP Checklists, adds `checklists_update` to `tools` in `full` and `no-delete`, adds `checklist` and `checklist_unavailable` to the output of `issue_context`, and adds a Checklist section to `readIssue`. Without it, the tools send no checklist request, and `call("checklists_update")` returns an error result with kind `plugin_off`. An unknown name throws a `TypeError`. `tools: ["checklists"]` filters the plugin's group like any other, but lists nothing without `plugins`. [Use Redmine plugins](../mcp/plugins.md#turn-on-typed-support-with-the-plugins-setting) describes the tool, the field, their errors, and why plugins are a setting and not a tool group.

## Check settings before you build the tools

The main entry also exports the limits and rules that the tools apply, so a host can check its own settings first:

| Export                                          | What it is                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DEFAULT_RESULT_BYTES`                          | The default of `maxResultBytes`: 32,000.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `MIN_RESULT_BYTES`                              | The smallest `maxResultBytes` the tools take: 1,000.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `MAX_RESULT_BYTES`                              | The largest `maxResultBytes` the tools take: 499,000.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `checkResultBytes(n)`                           | Throws the `TypeError` that `createRedmineTools` throws when `maxResultBytes` is outside those limits or not an integer.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `TEXT_FORMATTINGS`                              | The values `textFormatting` takes: `common_mark`, `textile`, and `none`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `checkTextFormatting(value)`                    | Throws the `TypeError` that `createRedmineTools` throws for a `textFormatting` that is not one of those values. Does nothing for `undefined`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `PLUGINS`                                       | The names `plugins` takes: `checklists`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `checkPlugins(names)`                           | Throws the `TypeError` that `createRedmineTools` throws for a `plugins` entry that is not one of those names. Does nothing for `undefined`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `MAX_UPLOAD_BYTES`                              | The largest file `attachments_upload` sends, and the largest attachment `attachments_download`, `text_read` and `readText` read as text: 5 MiB, 5,242,880 bytes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `DEFAULT_JOURNALS`                              | How many of the newest journals `issue_context` and `readIssue` include by default: 20.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `allows(access, tier)`                          | Whether the access mode `access` lists and runs the tools of `tier`, as the `tier` row in [What a definition holds](#what-a-definition-holds) describes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `TOOL_GROUPS`                                   | Each group name, `workflow`, an SDK namespace in snake case, or `checklists`, with the names of its tools.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `selectTools(names)`                            | The tools that group and tool names select, as `{ tools }`, or `{ problem }` with the reason when a name is unknown or `names` is empty.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `selectedTools(names)`                          | The tools that `tools` names, without the `text_read` that `createRedmineTools` adds beside a tool that returns ranges, or `undefined` for `undefined`. Throws the `TypeError` that `createRedmineTools` throws for an unknown name or an empty array.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `noneListed(tools, access, version, settings?)` | Says why none of `tools` would be listed under `access` and `version`, or returns `undefined` when one would. The reason is a `NoneListed`: `{kind: "plugin", plugin, tool}` for `checklists_update` alone without `plugins`, `{kind: "files_dir", tool}` for `attachments_save` alone without `dir`, `{kind: "upload_links", tool}` for `attachments_upload_link` alone without `uploadLinks`, and `{kind: "access", access, version}` otherwise. The reason names no option, so your program can name its own settings, as the MCP server names its environment variables. `settings` is `WorkflowSettings`, `{dir, textFormatting, readsMore, uploadLinks, plugins}`. Pass the files directory as `dir` when `files` is set, and `uploadLinks`, or any `{maxBytes}`, when `uploadLinks` is set, and the `plugins` option as `plugins`. `textFormatting`, and `readsMore`, which says that `path` may name a file outside `dir`, change only descriptions, not which tools are listed. |
| `noneListedText(reason)`                        | Returns a reason of `noneListed` in English, with the options of `createRedmineTools`, such as `no tool that is listed without the checklists plugin in the plugins option, which checklists_update needs`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `isApiPath(url)`                                | Whether `url`, absolute or relative to `baseUrl`, ends in Redmine's REST formats, a lower-case `.json` or `.xml`. Redmine answers 401 to a valid key on other paths, such as `my/page.js`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

## Hide credentials in your own log

The main entry exports the functions that hide credentials in tool results and in the MCP server's log, for a host that logs what the tools or the client see:

| Export                                | What it does                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `redactor(...auths)`                  | Returns a `Redact` function. It replaces each string `apiKey` or `bearer` credential of 20 or more characters in `auths` with `[hidden by @redmine-ts/toolkit]`, in a string and in each string of an array or object, and it replaces the value of every `api_key` field. It turns a `RedmineError` into its JSON first.                                           |
| `hidingKeys(fetch, redact, options?)` | Wraps `fetch` so that each response body passes through `redact`, with `"api_key"` values hidden in a body that is not JSON. It reads each body as text, which can change the bytes of a downloaded file. With `{ errorsOnly: true }`, a successful response passes through unread and only the others are hidden. A client that downloads files needs that option. |
| `forLog(error, redact)`               | Returns a copy of `error` for a log, with `redact` applied to its message, name, stack, fields, causes and inner errors. [Which credentials the server hides](../mcp/security.md#which-credentials-the-server-hides) describes the copy and its limits.                                                                                                             |

## Name the types in your code

The main entry exports the types of the values above:

| Type                  | What it is                                                                                                                                                                                                                                                                                                                                            |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RedmineToolsOptions` | The second argument of `createRedmineTools`, with the options that [`createRedmineMcpServer`](../mcp/embedding.md#serve-one-user-over-any-transport) lists.                                                                                                                                                                                           |
| `RedmineTools`        | What `createRedmineTools` returns: `tools`, `instructions`, `call`, `readIssue` and `readText`.                                                                                                                                                                                                                                                       |
| `RedmineTool`         | One entry of `tools`, with the fields in [What a definition holds](#what-a-definition-holds).                                                                                                                                                                                                                                                         |
| `Annotations`         | The hints in a definition's `annotations`: `readOnlyHint`, `destructiveHint`, `idempotentHint` and `openWorldHint`.                                                                                                                                                                                                                                   |
| `Tier`                | `"read"`, `"write"` or `"delete"`, the type of a definition's `tier`.                                                                                                                                                                                                                                                                                 |
| `CallToolResult`      | What `call` returns: `content`, and `structuredContent` or `isError`.                                                                                                                                                                                                                                                                                 |
| `ContentBlock`        | One block of a result's `content`: `{ type: "text", text }`, `{ type: "image", data, mimeType }` with `data` in base64, or a `ResourceLink`.                                                                                                                                                                                                          |
| `ResourceLink`        | `{ type: "resource_link", uri, name, title, mimeType }`, a link to the whole text that a result cut.                                                                                                                                                                                                                                                  |
| `TextTemplate`        | One entry of `TEXT_TEMPLATES`: `uriTemplate`, `name`, `title`, `description` and `mimeType`.                                                                                                                                                                                                                                                          |
| `JsonObject`          | An object with string keys, the type of `call`'s `args` and of `structuredContent`.                                                                                                                                                                                                                                                                   |
| `Observation`         | What the `observe` option gets. Each request to Redmine gives `{ kind: "exchange", method, url, status }`, and `status` is set once Redmine answers. `url` shows `[hidden by @redmine-ts/toolkit]` in place of the credential, unless `dangerouslyRevealApiKeys` is `true`. Each call that the access mode refuses gives `{ kind: "refused", tier }`. |
| `LocalFiles`          | The type of the `files` option, which `localFiles` builds.                                                                                                                                                                                                                                                                                            |
| `Redact`              | The function that `redactor` returns.                                                                                                                                                                                                                                                                                                                 |
| `NoneListed`          | What `noneListed` returns when no tool would be listed: the `plugin`, `files_dir`, `upload_links` or `access` reason.                                                                                                                                                                                                                                 |

## Resolve an issue update by name

The `@redmine-ts/toolkit/workflows` entry holds typed functions that read and write Redmine, with no zod, no result budget, and no text for a model. It is experimental, so its exports may change in a minor release. `resolveIssueUpdate(rm, lookups, update)` maps the names in an issue update to ids and checks them, with the rules of [`issues_propose_update`](../mcp/workflow-tools.md#propose-an-issue-update-by-name). It sends no write. `createLookups(rm)` returns a function that gives the cached statuses, trackers, priorities, current user, and custom field definitions. Call it once per client and pass its result, as the tools do.

```ts
import { createRedmine } from "@redmine-ts/sdk";
import { createLookups, resolveIssueUpdate } from "@redmine-ts/toolkit/workflows";

const rm = createRedmine({
  baseUrl: "https://tracker.example.com",
  auth: { apiKey: process.env.REDMINE_API_KEY! },
});
const lookups = createLookups(rm);

const resolved = await resolveIssueUpdate(rm, lookups(), {
  issue_id: 4812,
  status: "In Progress",
  assignee: "me",
  custom_fields: { Severity: "Major" },
});

if (resolved.refusals.length > 0) {
  console.error(resolved.refusals);
} else {
  console.log(resolved.diff);
  await rm.issues.update({ issue_id: 4812, ...resolved.changes, notes: "Taking this." });
}
```

The result holds `issue`, `diff`, `picks`, `refusals`, `custom_fields_from`, and `more_members`, as the tool returns them. The tool also adds a new subject to `diff`. `changes` holds the ids that `rm.issues.update` takes for each field that changes. A refused field is left out of it. Send it only when `refusals` is empty, as the example does. [Update an issue by name](#update-an-issue-by-name) does that and reads the result back. The entry also exports `MAX_MEMBERS` (500), `MAX_LOGIN_LOOKUPS` (25), `MAX_LISTED_PEOPLE` (25), and `LOOKUP_TTL_MS`, the 5 minutes that `createLookups` keeps a list.

## Update an issue by name

`applyIssueUpdate(rm, lookups, update)` runs what the [`issues_apply_update`](../mcp/workflow-tools.md#apply-an-issue-update-by-name) tool runs. It resolves the names as `resolveIssueUpdate` does, and takes `subject` and `notes` beside them. When every name resolves and something changes, it sends one update, then reads the issue back to check what Redmine applied and to find the journal that holds the notes. With `seen_journal_id`, it refuses the update over journals you have not read, as [below](#refuse-the-update-over-journals-you-have-not-read).

```ts
import { createRedmine } from "@redmine-ts/sdk";
import { applyIssueUpdate, createLookups } from "@redmine-ts/toolkit/workflows";

const rm = createRedmine({
  baseUrl: "https://tracker.example.com",
  auth: { apiKey: process.env.REDMINE_API_KEY! },
});
const lookups = createLookups(rm);

const result = await applyIssueUpdate(rm, lookups(), {
  issue_id: 4812,
  status: "In Progress",
  assignee: "me",
  notes: "Taking this.",
});

switch (result.outcome) {
  case "refused":
    console.error(result.refusals);
    break;
  case "unchanged":
    console.log("Nothing to change.");
    break;
  case "written":
    console.log(result.diff, result.not_applied, result.journal?.note);
    if (result.unverified !== undefined) {
      console.warn(`Saved, but reading the ${result.unverified} back failed.`);
    }
}
```

The result has an `outcome`, and each outcome carries `issue`, `picks`, `custom_fields_from`, and `more_members`:

| `outcome`   | Sent       | Also holds                                                    |
| ----------- | ---------- | ------------------------------------------------------------- |
| `refused`   | Nothing    | `refusals`, as `resolveIssueUpdate` returns them              |
| `unchanged` | Nothing    | Nothing more. Notes that are only whitespace count as absent. |
| `written`   | One update | `changes`, `diff`, `not_applied`, `journal`, and `unverified` |

After a write, `issue` is the issue as read back, unless `unverified` is `"issue"`. `changes` holds what `rm.issues.update` was sent. `diff` lists the changes Redmine applied, and `not_applied` lists the ones it answered success to and left out, each with the value it `wanted` and the `actual` value the issue holds. A `notes` entry in `not_applied` means no new journal of the key's user holds the notes. `journal` is `{ id, note }`, the journal of the notes and its N in `#note-N`, when one journal alone holds them. `unverified` is `"issue"` when reading the issue back failed, so `diff` lists what was sent, and `"notes"` when reading the journals or the current user failed, so the notes are unchecked. Redmine answered success in both cases, so do not send the update again. A read before the write that fails throws with its own `op`, and nothing was sent. An error with `op` `updateIssue` comes from the update itself.

### Refuse the update over journals you have not read

`seen_journal_id` in the update is the id of the newest journal you read, or `0` when the issue had none. With it, `applyIssueUpdate` sends the update as `rm.issues.update` with `expect: { last_journal_id }`, as [Refuse an update over journals you have not read](../sdk/writes.md#refuse-an-update-over-journals-you-have-not-read) describes. When the issue has a journal with a higher id, the call rejects with the SDK's `conflict` with `reason` `"journals_since"`. When it has none with that id, `reason` is `"journal_unknown"`. Either way nothing is sent:

```ts
const read = await rm.issues.get({ issue_id: 4812, include: ["journals"] });
const seen = Math.max(0, ...read.journals.map((journal) => journal.id));
try {
  const result = await applyIssueUpdate(rm, lookups(), {
    issue_id: 4812,
    status: "Resolved",
    notes: "Fixed in 2.4.1.",
    seen_journal_id: seen,
  });
  if (result.outcome === "written" && result.journals_after_write?.unseen.length) {
    console.warn(
      "Added since the check:",
      result.journals_after_write.unseen.map(({ id }) => id),
    );
  }
} catch (error) {
  if (!RedmineError.is(error, "conflict") || !("reason" in error.data)) {
    throw error;
  }
  console.log(
    error.data.reason === "journal_unknown"
      ? `Nothing was sent. #4812 has no journal ${seen} that this key can see.`
      : `Nothing was sent. #4812 has ${error.data.journals.length} new journals.`,
  );
}
```

- A refused or unchanged update sends no check, because it sends nothing.
- A `written` result also holds `journals_after_write`, `{ newest_journal_id, unseen }`. `newest_journal_id` is the highest journal id after the write. `unseen` lists the journals above the id you sent that are not this update's, in ascending order. A journal can land between the check and the write, so read those before you pass the new id. `journals_after_write` is absent when the issue could not be read back.
- With notes, the call skips the read before the write that finds the journal of the notes. The check found no journal above `seen_journal_id`, so a journal of the key's user above it with the notes is this update's.

## What stays behind MCP

The [`redmine://issues/{id}` resource](../mcp/workflow-tools.md#read-an-issue-as-a-resource) and the [HTTP handler](../mcp/embedding.md#serve-many-users-over-http) with its OAuth sign-in come only with the MCP server. `issue_context` returns the same issue data as the resource, and `readIssue` returns the resource's text.
