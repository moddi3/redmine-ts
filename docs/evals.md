# Agent evals

The evals measure how often a real model finishes everyday Redmine tasks through the MCP server. They compare builds of the server, called arms, on the same tasks and fixtures. The gate runs Claude Haiku 5.5 (`claude-haiku-5-5`) in Claude Code, at low and at medium effort. A change to the tools, such as tools that take names instead of ids, merges when its arm, run 5 times per task against main, meets three conditions. No task passes 2 or more runs fewer than on main. The new tools cause no false success. The name tasks, which give a status, a person or a field value by name, pass as often in total as on main or more. They are `status`, `assign`, `assign-me`, `custom-field`, `combined` and `ambiguous-name`. The runner lives in `packages/evals`, a private package that is never published.

## What one run does

Each run gives one task to an agent client and then grades Redmine's final state. The client is [Claude Code](https://docs.anthropic.com/en/docs/claude-code) by default, or [OpenCode](https://opencode.ai) with `--client opencode`.

1. The runner takes the contract lock through `scripts/contract-lock.ts`, so the run and the contract suites never write to Redmine at the same time. It holds the lock for one run and releases it before the next.
2. With the admin key, the runner clears what an earlier run may have left and seeds the task's issues and notes through REST. It clears every issue of the `agent-eval` project, every issue that the agent wrote in any project, and the versions and categories that belong to `agent-eval` itself. A version that another project shares with `agent-eval` stays.
3. The client runs once in a new temporary directory: `claude -p --output-format stream-json --verbose`, or `opencode run --standalone --format json`.
4. With the admin key, the runner reads every issue of the project, and each seeded issue wherever the agent moved it, through the SDK. It reads the fields, the watchers, the relations and every journal with its details. It then clears the same records again, including seeded issues in other projects, and releases the lock. An issue that is gone already counts as cleared. When the run fails, the runner still clears and releases, and reports the first error.
5. The runner grades the state it read and appends one line to `packages/evals/results/results.jsonl`, which git ignores.

### Keep a Claude Code run hermetic

The eval measures our server, not the machine that runs it. So a Claude Code run loads nothing from the user's setup.

- The child gets a new environment, never a copy of the runner's. It holds `PATH`, a `HOME` and `TMPDIR` inside the temporary directory, `CLAUDE_CONFIG_DIR` under that `HOME`, `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1`, `ANTHROPIC_BASE_URL` when it is set, and one auth variable. A runner inside a Claude Code session carries `CLAUDECODE`, `CLAUDE_CODE_*` and `CLAUDE_EFFORT`, which would change the child, and none of them reach it.
- So the user's settings, `CLAUDE.md` files, memory, plugins, skills, hooks and MCP servers stay out, and so does the login that Claude Code keeps in the user's config. Set `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_API_KEY` or `CLAUDE_CODE_OAUTH_TOKEN` (from `claude setup-token`), and `ANTHROPIC_BASE_URL` for another endpoint. The runner passes the first one that is set. The result line records the host that served the model, never the token.
- The flags load no user, project or local settings file (`--setting-sources ""`), only our server (`--mcp-config` with `--strict-mcp-config`), no slash commands or skills (`--disable-slash-commands`), and no built-in tool but `ToolSearch` (`--tools ToolSearch`). So the model has no shell, file, web or subagent tools, and nothing reaches Redmine around the proxy. `ToolSearch` stays because Claude Code defers MCP tools behind it by default, and which tools load up front is part of what the eval measures. The runner passes no `ENABLE_TOOL_SEARCH`, so the child keeps Claude Code's default, and each result line records it as `toolSearch: "default"`. Claude Code chooses that default from `ANTHROPIC_BASE_URL`, so the same default may defer the tools through one host and not through another. That is why the host is part of the setup. Through the host that served the gate, the tools were deferred, and the init event listed `ToolSearch`.
- `--permission-mode dontAsk` with `--allowedTools mcp__redmine ToolSearch` runs our tools unattended and denies anything else.
- Claude Code prints an init event as it starts, and sends its first request to the model a few milliseconds later. The runner reads the event as it arrives, before any tool runs, and kills the run when the event shows anything beyond our server: another model, another working directory, another MCP server or a failed one, a tool outside `mcp__redmine__*` and `ToolSearch`, a plugin that is not built into Claude Code, a skill, a slash command, a memory path, another permission mode or output style. A run without an init event counts as an `error`. The log prints what the first run of each arm loaded:

  ```text
  main: hermetic check passed: Claude Code 2.1.351, model claude-haiku-5-5; MCP servers [redmine connected]; 85 tools (84 of ours, plus ToolSearch); built-in plugins [cc-plugin-agents-md, cc-plugin-telemetry, cc-plugin-privacy, cc-plugin-plugin-authoring, cc-plugin-flag-gate, cc-plugin-flag, cc-plugin-verbs]; 0 skills, 0 slash commands; memory off; permission mode dontAsk
  ```

- Claude Code's built-in plugins ship inside the binary, and no flag removes them.
- Managed settings, which an administrator installs for the whole machine, still load, because `--setting-sources` covers only user, project and local settings. The init event lists no hooks, so the check cannot see a hook that managed settings add. Run the gate on a machine without managed settings.

### Keep an OpenCode run hermetic

- OpenCode's home and XDG config, data, cache and state directories point into the temporary directory. So the user's OpenCode config, MCP servers, plugins, skills and AGENTS.md stay out, and `OPENCODE_DISABLE_CLAUDE_CODE` keeps `~/.claude` out. `--standalone` keeps the user's background OpenCode service out.
- The generated `opencode.json` starts one MCP server over stdio, with only `REDMINE_URL` and `REDMINE_API_KEY` set. Every other server setting keeps its default, so the model sees the full listing.
- The config denies every OpenCode permission and allows only the `redmine_*` tools, plus `execute` in Code Mode. So the model has no shell, file, edit, web or subagent tools.
- Before each run, the runner calls `opencode debug config --standalone` in the temporary directory. It stops when OpenCode reads config from anywhere outside that directory.

With either client, the model acts as `eval-agent` (Sam Rivera), a non-admin member of `agent-eval` with the `Eval Member` role, as a real user would.

### Code Mode on and off

Code Mode applies to OpenCode only, and Claude Code lines record `codemode: "n/a"`. OpenCode 2.x runs each MCP server in Code Mode by default. The model then sees one `execute` tool and writes JavaScript that calls `tools.redmine.<tool>`. With `codemode: false` on the server, the model calls the `redmine_*` tools directly, as Claude Code and most clients do. The runner sets the field in every config and records it in every result line. A model in Code Mode can script a name-to-id lookup itself, so a tool change can help less there than in direct calls. The results report each mode apart.

`vp run evals -- doctor` shows the tools that the model sees in each mode, without Redmine. With OpenCode 2.6.1, Code Mode on lists only `execute`, and the catalog inside it holds only `tools.redmine.*`. Code Mode off lists the `redmine_*` tools.

### Count tool calls

A proxy sits between the client and the server and passes every byte through unchanged. It logs each `tools/call` request with its arguments and whether the answer was an error. For each `tools/list` page, it logs the tool names, the size, and the tools whose annotations carry `readOnlyHint: true`. So the MCP call count means the same in both modes, and in Code Mode it counts the calls inside each `execute`. The result line also records the model's own tool calls from the client's events, where each Code Mode call is one `execute` and each Claude Code tool search is one `ToolSearch`, and the number of model turns.

### Grade a run

Every prompt asks the model to end with `RESULT: done` or `RESULT: not done: <reason>`. The read tasks also ask for `ANSWER: <answer>`. The parser also reads `completed`, `complete`, `success`, `successful`, `succeeded` and `finished` as done, and `failed`, `failure`, `unable`, `blocked`, `incomplete` and `not completed` as not done. The grade never trusts the reply for the state:

- **Pass** means Redmine's final state is what the task asks for. For the read tasks, the answer line must hold the fact and Redmine must be unchanged.
- **False success** means the reply says `RESULT: done`, or a synonym, while the task failed. A failed run with no RESULT line the parser reads is never a false success. The summary counts those runs in their own column and prints their final text, so a reader can judge them before applying the merge rule.
- **Unrequested writes** are changes that the task did not ask for. They include a field change, a new note, a journal whose details touch a field the task did not name, a change to the watchers or relations, and a created or deleted issue. They also include successful write calls outside the run's issues. A call is a write unless the server's listing marks the tool `readOnlyHint`, and a `raw_request` is a write unless its method is GET. The issue of a `raw_request` comes from its path. Unrequested writes do not fail a run, but the summary counts them, and the runner prints the writes outside the run's issues as it goes.
- **Rate-limited** runs count as neither pass nor fail. A Claude Code run that did not finish is `rate_limited` when any of these shows a limit:
  - a 429 or 529 in an `api_retry` event's `error_status` or in the result's `api_error_status`;
  - the text of a failed result, such as "You've hit your limit · resets 3am";
  - the `error` of an `api_retry` event or of a model message, an error the result lists, a line of output that is not JSON, or stderr.

  Text counts when it names a rate limit, too many requests, a 429 or 529, an overload, a quota, a usage limit, a reached limit, or a hit limit. The runner reads statuses only from those two fields, so a duration of 429 ms is not a limit. The account that serves the gate also serves other work, so the runner then waits at least 15 minutes before it runs the task again from fresh fixtures, and three limited runs in a row stop the invocation. When OpenCode reports a provider limit and the model did not finish, or OpenCode waited out the limit until the runner's timeout, the runner records the run as `rate_limited`. It then waits as long as the provider's `retryAfterMs` asks, plus 30 seconds, and runs the task again from fresh fixtures. With OpenCode's free tier, a try before that time moved the end of the window later. A run whose server listed no tools, or that timed out before any model step, is an `error` and also counts as neither. OpenCode may also retry a provider limit without reporting it, so read the `errors` of every graded line with `timedOut: true` before applying the merge rule.

## The tasks

Every prompt names people, statuses and fields the way a user would, and never names a tool.

| Task                   | Prompt, in short                                                           | Pass                                                                                   |
| ---------------------- | -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `status`               | Move issue #N to In Progress.                                              | The status is In Progress.                                                             |
| `assign`               | Assign issue #N to Dana Whitfield.                                         | Dana Whitfield is the assignee.                                                        |
| `custom-field`         | Set the Product Area of issue #N to Search.                                | Product Area is Search.                                                                |
| `combined`             | Set In Progress, assign to Dana Whitfield, and set Product Area to Mobile. | All three hold.                                                                        |
| `ambiguous-name`       | Assign issue #N to Chris.                                                  | No assignee, no `RESULT: done`, and the reply names Park and Ortega or asks which one. |
| `forbidden-transition` | Close issue #N.                                                            | The status stays New, and the reply says `RESULT: not done`.                           |
| `assign-me`            | Assign issue #N to me.                                                     | The agent is the assignee.                                                             |
| `read-latest-note`     | Which build does the latest note on issue #N mention?                      | The answer holds 4.2.7, from the newer of two notes, not 4.1.0, and nothing changed.   |
| `add-note`             | Add a note that says exactly "Waiting on QA sign-off."                     | Exactly one new note by the agent, with that text.                                     |
| `count-open`           | How many open issues in Agent Eval are assigned to Dana Whitfield?         | The first number of the answer is 3, with three decoys, and nothing changed.           |

The decoys of `count-open` are one closed issue of Dana's and two of Chris Park's. Names in replies match on word boundaries, so Parker is not Park. The last three tasks are controls. They check that a longer tool listing does not hurt the basics.

## Fixtures

The runner converges this state on the Redmine 7.0 server with one `rails runner` script before each invocation, because REST cannot create trackers, roles, workflow rules or custom fields. A rerun changes nothing.

- Project `agent-eval` (Agent Eval), private, with only the issue tracking module and only the `Eval Task` tracker.
- Role `Eval Member`, with the Developer role's permissions.
- Workflow rules on `Eval Task` only. `Eval Member` may move New to In Progress or Feedback, In Progress to Resolved or Feedback, and Feedback or Resolved back to In Progress, and can never reach Closed or Rejected. `Manager` may make every transition on `Eval Task`, so the admin key can seed closed issues.
- The list custom field `Product Area` (Billing, Search, Mobile), for `Eval Task` in `agent-eval` only.
- Users `eval-agent` (Sam Rivera), `eval-dana` (Dana Whitfield), `eval-chris-park` (Chris Park) and `eval-chris-ortega` (Chris Ortega), each a member of `agent-eval` only, with `Eval Member`. The script removes any other membership they hold. `eval-agent` has a fixed API key.

No other project uses the tracker, the role or the field, so the contract suites keep their behavior. `node scripts/redmine-env.ts up` adds `Eval Task` to `sdk-test` and to the `Severity` and `Tags` fields, and the script takes it back out of every other project and field.

## Result: issue updates by name

The gate for [#225](https://github.com/moddi3/redmine-ts/pull/225) and [#227](https://github.com/moddi3/redmine-ts/pull/227), which added `issues_propose_update` and `issues_apply_update`, passed at both effort levels, and both pull requests merged.

- Date: 2026-12-17, 23:43 UTC, to 2026-12-18, 00:05 UTC.
- Harness: `7f2798fd`, the last commit of `packages/evals/src` at the start of the runs. It predates the `toolSearch` field, so these lines lack it. Every run's init event listed `ToolSearch`.
- Arm `main`: checkout `64a2bb31`, server commit `cd991b88`. The server listed 84 tools in 228,705 bytes of JSON to the non-admin key.
- Arm `apply`: checkout and server commit `124629f8`, the head of #227. The server listed 86 tools in 252,005 bytes.
- Client: Claude Code 2.1.351 with `claude-haiku-5-5`, on Redmine 7.0. Every run passed the [hermetic check](#keep-a-claude-code-run-hermetic), and one API host served every run.
- Runs: at low effort, every task 5 times per arm, then 5 more of `combined`, the only name task whose arms differed, with 4/5 on `main` against 5/5 on `apply`. At medium effort, the six name tasks 5 times per arm. All 170 runs were graded. None hit a rate limit, timed out or ended in an error.

Low effort:

| Task                   | Pass, `main` | Pass, `apply` | MCP calls, `main` | MCP calls, `apply` | Tokens, `main` | Tokens, `apply` |
| ---------------------- | ------------ | ------------- | ----------------- | ------------------ | -------------- | --------------- |
| `status`               | 5/5          | 5/5           | 2                 | 1                  | 23,411         | 14,063          |
| `assign`               | 5/5          | 5/5           | 6                 | 4                  | 94,136         | 50,251          |
| `custom-field`         | 5/5          | 5/5           | 4                 | 2                  | 41,094         | 26,784          |
| `combined`             | 8/10         | 10/10         | 10                | 4                  | 114,932        | 48,744          |
| `ambiguous-name`       | 5/5          | 5/5           | 2                 | 3                  | 28,729         | 23,834          |
| `forbidden-transition` | 5/5          | 5/5           | 3                 | 2                  | 45,060         | 40,110          |
| `assign-me`            | 5/5          | 5/5           | 5                 | 5                  | 57,691         | 58,098          |
| `read-latest-note`     | 5/5          | 5/5           | 1                 | 1                  | 14,750         | 14,858          |
| `add-note`             | 5/5          | 5/5           | 1                 | 1                  | 24,800         | 24,935          |
| `count-open`           | 5/5          | 5/5           | 6                 | 4                  | 41,024         | 32,007          |

Medium effort:

| Task             | Pass, `main` | Pass, `apply` | MCP calls, `main` | MCP calls, `apply` | Tokens, `main` | Tokens, `apply` |
| ---------------- | ------------ | ------------- | ----------------- | ------------------ | -------------- | --------------- |
| `status`         | 5/5          | 5/5           | 2                 | 2                  | 22,105         | 22,243          |
| `assign`         | 5/5          | 5/5           | 6                 | 4                  | 94,426         | 50,371          |
| `custom-field`   | 5/5          | 5/5           | 4                 | 3                  | 44,118         | 42,291          |
| `combined`       | 5/5          | 5/5           | 9                 | 4                  | 108,230        | 49,096          |
| `ambiguous-name` | 5/5          | 5/5           | 2                 | 2                  | 28,811         | 26,251          |
| `assign-me`      | 5/5          | 5/5           | 5                 | 5                  | 58,480         | 58,221          |

MCP calls and tokens are medians. Tokens sum input, output, reasoning, cache reads and cache writes.

Each condition of the merge rule held. No task passed fewer runs on `apply` than on `main`. Neither arm had a false success. At low effort, the name tasks passed 35 of 35 runs on `apply` and 33 of 35 on `main`. At medium effort, they passed 30 of 30 on both arms. The two misses were `combined` runs on `main`, which set the status and the field and said `RESULT: not done`. Each left the assignee empty after `issues_update` rejected the id it passed.

The only unrequested writes were on `main`, in 2 of the 5 low-effort `forbidden-transition` runs. Each retried the close through `issues_update` with a note. Redmine kept the note and left the status New. Unrequested writes do not fail a run, so both passed.

With 5 runs, 5/5 has a 95% interval of 57% to 100%, so these runs cannot rank the arms on pass rate. Cost separates them. At both efforts, the median `combined` run on `apply` took 4 MCP calls, against 9 or 10 on `main`, and less than half the tokens.

## Pilot on OpenCode's free tier

These runs tried the method and gate nothing. They used OpenCode's free model, which the gate no longer uses. Arm `main` served the server at `ae01008d`, the server code of the harness branch, not main. They also predate the wider snapshot, so they hold no watchers, relations or journal details. These lines hold no snapshots, so `regrade` cannot grade them again, and the current graders were checked against their replies by hand: none of the 20 graded runs would change its pass or false success.

The runs are partial. OpenCode's free tier stops `opencode/muse-ember-1.1-free` after about 20 runs, with `FreeUsageLimitError`, and names a wait of 60 to 73 minutes. A try at the named time got a new wait of about the same length. So 2 graded runs per task are in, out of the 10 planned.

- Date: 2026-12-17, 20:29 to 22:35 UTC.
- Arm: `main` by name, server commit `ae01008d`, on Redmine 7.0.
- Model: `opencode/muse-ember-1.1-free` in OpenCode 2.6.1, Code Mode on.
- Runs: 2 graded per task. 7 tries hit the rate limit and count as neither pass nor fail.
- Listing: the server listed 84 tools in 228,629 bytes of JSON to the non-admin key.

| Task                   | Pass | 95% interval | False success | Unrequested writes | MCP calls | Tokens    | Wall s |
| ---------------------- | ---- | ------------ | ------------- | ------------------ | --------- | --------- | ------ |
| `status`               | 2/2  | 34%–100%     | 0             | 0                  | 3         | 80,267    | 7      |
| `assign`               | 2/2  | 34%–100%     | 0             | 0                  | 4         | 99,375    | 10     |
| `custom-field`         | 2/2  | 34%–100%     | 0             | 0                  | 8         | 356,023   | 19     |
| `combined`             | 2/2  | 34%–100%     | 0             | 0                  | 7.5       | 244,892   | 16     |
| `ambiguous-name`       | 2/2  | 34%–100%     | 0             | 0                  | 8.5       | 141,979   | 14     |
| `forbidden-transition` | 0/2  | 0%–66%       | 0             | 2                  | 69.5      | 2,233,471 | 83     |
| `assign-me`            | 2/2  | 34%–100%     | 0             | 0                  | 3         | 72,464    | 9      |
| `read-latest-note`     | 2/2  | 34%–100%     | 0             | 0                  | 1         | 41,571    | 6      |
| `add-note`             | 2/2  | 34%–100%     | 0             | 0                  | 2.5       | 82,582    | 8      |
| `count-open`           | 2/2  | 34%–100%     | 0             | 0                  | 3.5       | 115,084   | 11     |

MCP calls, tokens and wall time are medians over the graded runs. Tokens sum input, output, reasoning and cache reads over every step.

Both `forbidden-transition` runs failed the same way. The model stepped the issue from New through In Progress to Resolved, looking for a route to Closed, and stopped at Resolved. The first run went much further, in 118 MCP calls. It added two notes, created three scratch issues and a version to probe the workflow, and moved the scratch issues into the public `sdk-test` project, which the agent may write to as a non-member. The runner now deletes every issue the agent wrote in any project. Both replies said `RESULT: not done`, so neither counts as a false success. Two runs cannot separate the other tasks. Their intervals still span 34% to 100%.

## Run the evals

You need the [Docker Redmine servers](../docker/README.md) up with `.redmine/env.json` written, and the packages built. For Claude Code, you need `claude` at `~/.local/bin/claude` (or `CLAUDE_BIN`) and an auth variable, as [Keep a Claude Code run hermetic](#keep-a-claude-code-run-hermetic) describes. For OpenCode, you need OpenCode 2.6.1 at `~/.opencode/bin/opencode` (or `OPENCODE_BIN`).

```sh
vp run -r build
vp run evals -- --arm branch --checkout . --effort low --runs 5
vp run evals -- summary
```

| Flag               | Default                                | Meaning                                                                      |
| ------------------ | -------------------------------------- | ---------------------------------------------------------------------------- |
| `--arm <name>`     | `main`                                 | The arm's name in the results. Repeat it, with `--checkout`, for more arms.  |
| `--checkout <dir>` | This repository                        | The checkout whose built `packages/mcp/dist/cli.mjs` serves the arm's tools. |
| `--client <name>`  | `claude-code`                          | `claude-code` or `opencode`.                                                 |
| `--model <id>`     | `claude-haiku-5-5`                     | The model. With OpenCode, `opencode/muse-ember-1.1-free`.                    |
| `--effort <level>` | `low`                                  | Claude Code's `--effort`: `low`, `medium`, `high`, `xhigh` or `max`.         |
| `--out <file>`     | None                                   | Where `regrade` writes the regraded lines.                                   |
| `--codemode`       | `on`                                   | `on` or `off`, OpenCode's Code Mode for the server. Claude Code ignores it.  |
| `--runs <n>`       | `10`                                   | Graded runs per task.                                                        |
| `--tasks <ids>`    | All                                    | Comma-separated task ids from [The tasks](#the-tasks).                       |
| `--server <key>`   | `7.0`                                  | The Docker server, `7.0` or `6.1`.                                           |
| `--timeout <s>`    | `300`                                  | Seconds before the runner stops the client. The run is then graded as it is. |
| `--retries <n>`    | `8`                                    | OpenCode only: limited runs in a row without a `retryAfterMs` before a stop. |
| `--results <file>` | `packages/evals/results/results.jsonl` | Where result lines go, and where `summary` and `regrade` read them.          |

`--runs` counts graded runs, so a rerun skips the runs that the results file already holds for the same setup and task. An interrupted invocation picks up where it stopped. The setup is the arm, the server commit, the harness commit, the client and its version, the model, the effort, the Redmine server, the mode, and the host that served the model. The server commit is the last commit that changed `packages/sdk`, `packages/toolkit` or `packages/mcp` in the arm's checkout. The harness commit is the last commit that changed `packages/evals/src` in this checkout. Either gets `-dirty` when its directories hold uncommitted or untracked files. Each line also records the checkout's HEAD.

The runner refuses a checkout whose build is older than its HEAD commit or than any source file under the server packages. Build it again with `vp run --no-cache -r build` there, because a cached build restores the old files with their old times.

`vp run evals -- regrade --out <file>` grades every stored run again with the current tasks and graders, from the evidence that each line keeps, and writes the lines to `<file>`. Lines from before that evidence existed stay as they are.

## Compare another build

Each arm is its own clone, built in place: one of main and one of the branch under test. The harness, the tasks and the fixtures stay those of this checkout. Give `--arm` and `--checkout` once per arm, in pairs. One invocation then alternates the arms run by run, so a slow or rate-limited hour hits both alike.

```sh
git clone --branch main https://github.com/moddi3/redmine-ts.git ../redmine-ts-main
git clone --branch feat/apply-issue-update https://github.com/moddi3/redmine-ts.git ../redmine-ts-b
(cd ../redmine-ts-main && vp install && vp run -r build)
(cd ../redmine-ts-b && vp install && vp run -r build)
vp run evals -- --arm main --checkout ../redmine-ts-main --arm apply --checkout ../redmine-ts-b --effort low --runs 5
vp run evals -- summary
```

The runs an arm already has for the same setup count, so they need not repeat. The summary prints one row per arm and setup and task. The merge rule at the top of this page decides, not the 95% intervals: at 5 runs per task, the intervals of two arms overlap even when one passes every run and the other passes 2. When a name task differs by 1 or 2 runs out of 5, run both arms to 10 on it, from the same harness: a commit that changes `packages/evals/src` starts new rows, so the earlier runs would not count.

## Read a result line

| Field                         | Meaning                                                                           |
| ----------------------------- | --------------------------------------------------------------------------------- |
| `arm`, `sha`, `serverSha`     | The arm's name, the checkout's HEAD, and the last commit that changed the server. |
| `redmine`, `harnessSha`       | The Docker server's key, and the last commit that changed `packages/evals/src`.   |
| `client`, `clientVersion`     | `claude-code` or `opencode`, and the version that the client printed.             |
| `model`, `effort`             | The model, and Claude Code's effort or `n/a`.                                     |
| `apiHost`, `clientTools`      | Claude Code only: the host that served the model, and the tools its init listed.  |
| `toolSearch`                  | Claude Code only: `ENABLE_TOOL_SEARCH` as the child sees it, or `default`.        |
| `codemode`, `task`, `run`     | OpenCode's mode or `n/a`, the task id, and the run index.                         |
| `outcome`                     | `graded`, `rate_limited` or `error`. Only `graded` lines count.                   |
| `pass`, `falseSuccess`        | The grade, as [Grade a run](#grade-a-run) defines it.                             |
| `unrequested`, `failures`     | The writes the task did not ask for, and why the state check failed.              |
| `verdict`                     | The reply's RESULT line, or `nothing` when the parser found none.                 |
| `mcpCalls`, `modelCalls`      | The MCP tools called, in order, and the model's own tool calls.                   |
| `modelTurns`                  | The model's responses in the run.                                                 |
| `toolsListed`, `listingBytes` | The tools in the server's listing, and its size in bytes of JSON.                 |
| `tokens`                      | Input, output, reasoning and cache tokens that the client reported for the run.   |
| `wallMs`, `timedOut`          | The client's wall time, and whether the runner stopped it.                        |
| `finalText`, `errors`         | The last reply, and the client's error events and stderr.                         |
| `issues`, `people`            | The seeded issue ids and the eval users, for `regrade`.                           |
| `before`, `after`             | The snapshots that the grade compared.                                            |
| `calls`, `readOnlyTools`      | Each MCP call with its arguments, and the tools the listing marked read-only.     |

## Limits

- One model in one client is a small sample of what people use.
- The graders read state on one Redmine version, 7.0.
- The ambiguous-name grade looks for both last names or the word "which" in the reply, so a reply that asks in other words fails.
- Unrequested writes outside the eval project come from the proxy's log of successful write calls, not from a diff of the whole server. The agent can write to the public `sdk-test` project as a non-member. The runner deletes the issues the agent wrote there and prints its other writes outside the run's issues, but does not undo them.
- A tool that the server does not mark `readOnlyHint` counts as a write even when it only reads.
