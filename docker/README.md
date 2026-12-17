# Contract-test Redmine servers

`docker/compose.yaml` runs real Redmine servers for the contract tests of both packages. It is a test fixture that seeds known passwords and API keys. It does not deploy Redmine or the MCP server for real use. [Run a shared server for claude.ai and ChatGPT](../docs/mcp/http-and-oauth.md) covers deploying the MCP server.

Each server uses the image's built-in SQLite, so there is no database container. `DATABASE_URL` in `docker/compose.yaml` gives SQLite a 5-second busy timeout, which the image's `database.yml` lacks. Without that timeout, parallel test files that write at once get 500s with `database is locked`.

## Commands

From the repo root:

- `node scripts/redmine-env.ts up` starts the servers, seeds them, and writes `.redmine/env.json`. You can rerun it safely.
- `node scripts/redmine-env.ts smoke` runs a REST sanity check against every server and exits non-zero on failure.
- `node scripts/redmine-env.ts down` removes the containers and volumes, which wipes all data.
- `node scripts/redmine-env.ts env` prints `.redmine/env.json`.

The root `package.json` also has `redmine:up`, `redmine:smoke`, and `redmine:down` scripts. Run the script directly instead of through `vp run`. Docker state is not an input of the `vp run` cache, so after Docker restarts, `vp run redmine:up` can replay an old success and start nothing. [Run the contract tests](../CONTRIBUTING.md#run-the-contract-tests) shows the whole sequence.

## Servers

| Key           | Service             | Version | URL                             |
| ------------- | ------------------- | ------- | ------------------------------- |
| `7.0`         | `redmine70`         | 7.0     | `http://localhost:3070`         |
| `6.1`         | `redmine61`         | 6.1     | `http://localhost:3061`         |
| `7.0-subpath` | `redmine70-subpath` | 7.0     | `http://localhost:3071/redmine` |

The subpath server catches clients that build URLs with `new URL('/issues.json', base)`, which drops `/redmine/`. The image's `rails server` ignores `RAILS_RELATIVE_URL_ROOT` for routing. A small `config.ru`, inlined in `docker/compose.yaml` as a compose config, mounts the app under that path instead. Nothing in the compose file references a host path, so `up` from any checkout or worktree gets the same containers instead of recreating them. The seed sets fixed API keys.

## Seeded state

- REST API enabled and default data loaded (trackers, statuses, priorities, roles, time entry activities).
- `admin` (password `sdk-admin-pass-1`) and `jsmith` (password `sdk-user-pass-1`), both active with no forced password change, each with an API key.
- Public project `sdk-test` with all trackers and the issue tracking, time tracking, wiki, news, files, and documents modules. `jsmith` is a Developer member.
- `oeditor` (password `sdk-own-editor-pass-1`), a member of `sdk-test` with the `Own Issues Editor` role, which may view and add issues and edit only its own. It has no API key, so tests act as it with `as`.
- Issue custom fields `Severity` (list S1, S2, S3, single value) and `Tags` (list a, b, c, multiple), for all projects and trackers, both usable as `cf_<id>` filters. Redmine silently ignores a `cf_<id>` filter on a field without `is_filter`, so the seed sets `is_filter` on both fields.
- After `vp run evals`, the 7.0 server also holds the agent evals' private `agent-eval` project, the `Eval Task` tracker, the `Eval Member` role, the `Product Area` field, and four `eval-*` users. [Fixtures](../docs/evals.md#fixtures) lists them. `up` enables every tracker on `sdk-test` and every field on every tracker, so it adds `Eval Task` to them. The next eval run takes it back out.

## Timing

You must pull the images first. From the repository root, `docker compose -f docker/compose.yaml pull` pulls them. A cold `up` from no containers takes about 25 seconds, mostly Rails boot and `db:migrate`. A rerun on running servers takes under 10 seconds.
