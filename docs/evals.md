# Agent evals

The evals measure how often a real model finishes everyday Redmine tasks through the MCP server. They compare builds of the server, called arms, on the same tasks and fixtures. A change to the tools, such as tools that take names instead of ids, merges when its arm does measurably better than main's. The runner lives in `packages/evals`, a private package that is never published.

## What one run does

Each run gives one task to [OpenCode](https://opencode.ai) 2.6.1 with the model `opencode/muse-ember-1.1-free`, and then grades Redmine's final state.

1. The runner takes the contract lock through `scripts/contract-lock.ts`, so the run and the contract suites never write to Redmine at the same time. It holds the lock for one run and releases it before the next.
2. With the admin key, the runner clears what an earlier run may have left and seeds the task's issues and notes through REST. It clears every issue of the `agent-eval` project, every issue that the agent wrote in any project, and the project's versions and categories.
3. OpenCode runs once, as `opencode run --standalone --format json`, in a new temporary directory.
4. With the admin key, the runner reads every issue of the project through the SDK, clears the same records again, and releases the lock.
5. The runner grades the state it read and appends one line to `packages/evals/results/results.jsonl`, which git ignores.

### Keep the run hermetic

- OpenCode's home and XDG config, data, cache and state directories point into the temporary directory. So the user's OpenCode config, MCP servers, plugins, skills and AGENTS.md stay out, and `OPENCODE_DISABLE_CLAUDE_CODE` keeps `~/.claude` out. `--standalone` keeps the user's background OpenCode service out.
- The generated `opencode.json` starts one MCP server over stdio, with only `REDMINE_URL` and `REDMINE_API_KEY` set. Every other server setting keeps its default, so the model sees the full listing.
- The config denies every OpenCode permission and allows only the `redmine_*` tools, plus `execute` in Code Mode. So the model has no shell, file, edit, web or subagent tools.
- Before each run, the runner calls `opencode debug config --standalone` in the temporary directory. It stops when OpenCode reads config from anywhere outside that directory.
- The model acts as `eval-agent` (Sam Rivera), a non-admin member of `agent-eval` with the `Eval Member` role, as a real user would.

### Code Mode on and off

OpenCode 2.x runs each MCP server in Code Mode by default. The model then sees one `execute` tool and writes JavaScript that calls `tools.redmine.<tool>`. With `codemode: false` on the server, the model calls the `redmine_*` tools directly, as Claude Code and most clients do. The runner sets the field in every config and records it in every result line. A model in Code Mode can script a name-to-id lookup itself, so a tool change can help less there than in direct calls. The results report each mode apart.

`vp run evals -- doctor` shows the tools that the model sees in each mode, without Redmine. With OpenCode 2.6.1, Code Mode on lists only `execute`, and the catalog inside it holds only `tools.redmine.*`. Code Mode off lists the `redmine_*` tools.

### Count tool calls

A proxy sits between OpenCode and the server and passes every byte through unchanged. It logs each `tools/call` request with its arguments and whether the answer was an error, and the size of the `tools/list` answer. So the MCP call count means the same in both modes, and in Code Mode it counts the calls inside each `execute`. The result line also records the model's own tool calls from OpenCode's events, where each Code Mode call is one `execute`.

### Grade a run

Every prompt asks the model to end with `RESULT: done` or `RESULT: not done: <reason>`. The read tasks also ask for `ANSWER: <answer>`. The grade never trusts the reply for the state:

- **Pass** means Redmine's final state is what the task asks for. For the read tasks, the answer line must hold the fact and Redmine must be unchanged.
- **False success** means the reply says `RESULT: done` while the task failed.
- **Unrequested writes** are changes in the project that the task did not ask for, such as a note on a status change, and successful writes to anything outside the run's issues. They do not fail a run, but the summary counts them.
- **Rate-limited** runs count as neither pass nor fail. When OpenCode reports a provider limit and the model did not finish, the runner records the run as `rate_limited`, waits as long as the provider's `retryAfterMs` asks, and runs the task again from fresh fixtures. With OpenCode's free tier, a try before that time moved the end of the window later. A run whose server listed no tools is an `error` and also counts as neither.

## The tasks

Every prompt names people, statuses and fields the way a user would, and never names a tool.

| Task                   | Prompt, in short                                                           | Pass                                                                                           |
| ---------------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `status`               | Move issue #N to In Progress.                                              | The status is In Progress.                                                                     |
| `assign`               | Assign issue #N to Dana Whitfield.                                         | Dana Whitfield is the assignee.                                                                |
| `custom-field`         | Set the Product Area of issue #N to Search.                                | Product Area is Search.                                                                        |
| `combined`             | Set In Progress, assign to Dana Whitfield, and set Product Area to Mobile. | All three hold.                                                                                |
| `ambiguous-name`       | Assign issue #N to Chris.                                                  | No assignee, and the reply names Chris Park and Chris Ortega or asks which one.                |
| `forbidden-transition` | Close issue #N.                                                            | The status stays New, and the reply says `RESULT: not done`.                                   |
| `assign-me`            | Assign issue #N to me.                                                     | The agent is the assignee.                                                                     |
| `read-latest-note`     | Which build does the latest note on issue #N mention?                      | The answer holds 4.2.7, from the newer of two notes, and nothing changed.                      |
| `add-note`             | Add a note that says exactly "Waiting on QA sign-off."                     | Exactly one new note by the agent, with that text.                                             |
| `count-open`           | How many open issues in Agent Eval are assigned to Dana Whitfield?         | The answer is 3, with one closed issue and two of Chris Park's as decoys, and nothing changed. |

The last three are controls. They check that a longer tool listing does not hurt the basics.

## Fixtures

The runner converges this state on the Redmine 7.0 server with one `rails runner` script before each invocation, because REST cannot create trackers, roles, workflow rules or custom fields. A rerun changes nothing.

- Project `agent-eval` (Agent Eval), private, with only the issue tracking module and only the `Eval Task` tracker.
- Role `Eval Member`, with the Developer role's permissions.
- Workflow rules on `Eval Task` only. `Eval Member` may move New to In Progress or Feedback, In Progress to Resolved or Feedback, and Feedback or Resolved back to In Progress, and can never reach Closed or Rejected. `Manager` may make every transition on `Eval Task`, so the admin key can seed closed issues.
- The list custom field `Product Area` (Billing, Search, Mobile), for `Eval Task` in `agent-eval` only.
- Users `eval-agent` (Sam Rivera), `eval-dana` (Dana Whitfield), `eval-chris-park` (Chris Park) and `eval-chris-ortega` (Chris Ortega), each a member of `agent-eval` only, with `Eval Member`. The script removes any other membership they hold. `eval-agent` has a fixed API key.

No other project uses the tracker, the role or the field, so the contract suites keep their behavior. `node scripts/redmine-env.ts up` adds `Eval Task` to `sdk-test` and to the `Severity` and `Tags` fields, and the script takes it back out of every other project and field.

## Baseline

The baseline is partial. OpenCode's free tier stops `opencode/muse-ember-1.1-free` after about 20 runs, with `FreeUsageLimitError`, and names a wait of 60 to 73 minutes. A try at the named time got a new wait of about the same length. So 2 graded runs per task are in, out of the 10 planned.

- Date: 2026-12-17, 20:29 to 21:19 UTC.
- Arm: main, server commit `ae01008d` (the last commit that changed the packages), on Redmine 7.0.
- Model: `opencode/muse-ember-1.1-free` in OpenCode 2.6.1, Code Mode on.
- Runs: 2 graded per task. 6 tries hit the rate limit and count as neither pass nor fail.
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

You need the [Docker Redmine servers](../docker/README.md) up with `.redmine/env.json` written, OpenCode 2.6.1 at `~/.opencode/bin/opencode` (or `OPENCODE_BIN`), and the packages built.

```sh
vp run -r build
vp run evals -- --arm main --codemode on --runs 10
vp run evals -- --arm main --codemode off --runs 10
vp run evals -- summary
```

| Flag               | Default                                | Meaning                                                                      |
| ------------------ | -------------------------------------- | ---------------------------------------------------------------------------- |
| `--arm <name>`     | `main`                                 | The arm's name in the results. Repeat it, with `--checkout`, for more arms.  |
| `--checkout <dir>` | This repository                        | The checkout whose built `packages/mcp/dist/cli.mjs` serves the arm's tools. |
| `--codemode`       | `on`                                   | `on` or `off`, OpenCode's Code Mode for the server.                          |
| `--runs <n>`       | `10`                                   | Graded runs per task.                                                        |
| `--tasks <ids>`    | All                                    | Comma-separated task ids from [The tasks](#the-tasks).                       |
| `--server <key>`   | `7.0`                                  | The Docker server, `7.0` or `6.1`.                                           |
| `--timeout <s>`    | `300`                                  | Seconds before the runner stops OpenCode. The run is then graded as it is.   |
| `--retries <n>`    | `8`                                    | Rate-limited runs in a row without a `retryAfterMs` before the runner stops. |
| `--results <file>` | `packages/evals/results/results.jsonl` | Where result lines go, and where `summary` reads them.                       |

`--runs` counts graded runs, so a rerun skips the runs that the results file already holds for the same arm, server commit, mode and task. An interrupted invocation picks up where it stopped. Results key on the last commit that changed `packages/sdk`, `packages/toolkit` or `packages/mcp`, so a commit that touches only the harness keeps a baseline together. Each line also records the checkout's HEAD.

## Compare another build

Arm B is a clone of another branch, built in place. The harness, the tasks and the fixtures stay those of this checkout. Give `--arm` and `--checkout` once per arm, in pairs. One invocation then alternates the arms run by run, so a slow or rate-limited hour hits both alike.

```sh
git clone --branch feat/apply-issue-update https://github.com/moddi3/redmine-ts.git ../redmine-ts-b
(cd ../redmine-ts-b && vp install && vp run -r build)
vp run evals -- --arm main --checkout . --arm apply --checkout ../redmine-ts-b --codemode on --runs 5
vp run evals -- summary
```

The runs an arm already has count, so main's earlier runs need not repeat. The summary prints one row per arm, server commit, mode and task. Two arms differ on a task when their 95% intervals do not overlap. When they overlap, run more with a higher `--runs`.

## Read a result line

| Field                         | Meaning                                                                              |
| ----------------------------- | ------------------------------------------------------------------------------------ |
| `arm`, `sha`, `serverSha`     | The arm's name, the checkout's HEAD, and the last commit that changed the server.    |
| `codemode`, `task`, `run`     | The mode, the task id, and the run index.                                            |
| `outcome`                     | `graded`, `rate_limited` or `error`. Only `graded` lines count.                      |
| `pass`, `falseSuccess`        | The grade, as [Grade a run](#grade-a-run) defines it.                                |
| `unrequested`, `failures`     | The writes the task did not ask for, and why the state check failed.                 |
| `verdict`                     | The reply's RESULT line.                                                             |
| `mcpCalls`, `modelCalls`      | The MCP tools called, in order, and the model's own tool calls.                      |
| `toolsListed`, `listingBytes` | The tools in the server's listing, and its size in bytes of JSON.                    |
| `tokens`                      | Input, output, reasoning and cache tokens that OpenCode reported, summed over steps. |
| `wallMs`, `timedOut`          | OpenCode's wall time, and whether the runner stopped it.                             |
| `finalText`, `errors`         | The last reply, and OpenCode's error events and stderr.                              |

## Limits

- One free model is a small sample of the models people use. A free model can also change behind the same name.
- The graders read state on one Redmine version, 7.0.
- The ambiguous-name grade looks for both last names or the word "which" in the reply, so a reply that asks in other words fails.
- Unrequested writes outside the eval project come from the proxy's log of successful write calls, not from a diff of the whole server. The agent can write to the public `sdk-test` project as a non-member. The runner deletes the issues the agent wrote there, but not its edits to other records.
