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

## Test plugins on Redmine 6.1 and 7.0

`docker/plugins/compose.yaml` runs two more Redmines with plugins installed. It is a separate Compose project, `redmine-ts-plugins`, with its own ports and env file. Neither its `up` nor its `down` touches the servers above, and the contract suites never see it. It starts only when you ask:

- `node scripts/redmine-plugins.ts up` builds the images on first use, starts the servers, seeds them, and writes `.redmine/plugins.json`. You can rerun it safely.
- `node scripts/redmine-plugins.ts smoke` checks the Checklists REST API on both servers and exits non-zero on failure. On a throwaway issue, it adds an item with `PUT issues/:id.json` and an index-keyed `checklists_attributes`, reads it back with `GET issues/:id/checklists.json`, ticks it as `doer`, and deletes the issue.
- `vp run test:plugins` in `packages/toolkit` runs the plugin contract tests on both servers, as each seeded user.
- `node scripts/redmine-plugins.ts down` removes the containers and volumes, which wipes all data. The images stay.

| Key   | Service             | Image                          | URL                     |
| ----- | ------------------- | ------------------------------ | ----------------------- |
| `7.0` | `redmine70-plugins` | `redmine-ts-plugins-local:7.0` | `http://localhost:3170` |
| `6.1` | `redmine61-plugins` | `redmine-ts-plugins-local:6.1` | `http://localhost:3161` |

`docker/plugins/Dockerfile` builds both images on the `redmine:6.1` and `redmine:7.0` images above. It adds two plugins, each pinned by commit and checked against a SHA-256 of its archive:

| Plugin                     | Version | Source                                                                                          | Commit     |
| -------------------------- | ------- | ----------------------------------------------------------------------------------------------- | ---------- |
| RedmineUP Checklists Light | 4.1.0   | [jirutka/redmine_checklists](https://github.com/jirutka/redmine_checklists), a public mirror    | `907190a8` |
| issue_templates            | 1.2.3   | [agileware-jp/redmine_issue_templates](https://github.com/agileware-jp/redmine_issue_templates) | `af6e8401` |

Checklists needs the `redmineup` gem, which the build pins to 1.1.19. Each image adds about 50 MB to its base image. On 2026-12-18, a first `up` that built both images from pulled base images took 53 seconds. A cold `up` with the images built takes about 15 seconds.

**Never push or publish these images.** RedmineUP releases the Ruby code of Checklists under the GPL, but its images, stylesheets, manuals and JavaScript under the RedmineUP Proprietary Use License, which forbids redistributing them. The image name has no registry, and no workflow builds or pushes it. To free the disk, run `docker image rm redmine-ts-plugins-local:6.1 redmine-ts-plugins-local:7.0`. The next `up` builds them again.

The seed:

- Enables the REST API and loads the default data.
- Creates `admin` (password `plugins-admin-pass-1`), `member` (password `plugins-member-pass-1`), `doer` (password `plugins-doer-pass-1`), `viewer` (password `plugins-viewer-pass-1`), and `outsider` (password `plugins-outsider-pass-1`).
- Creates the private project `plugins-test` with all trackers and the issue tracking and issue templates modules. Checklists has no project module of its own.
- Makes `member` a `Checklist Editor`, who may add, edit, and tick checklist items and edit issue templates. Makes `doer` a `Checklist Doer`, with `done_checklists` but not `edit_checklists`. Makes `viewer` a `Checklist Viewer`, who may edit issues and view checklists but not change them. Makes `outsider` an `Issue Editor`, who may edit issues and has no checklist permission.
- Leaves the API keys to Redmine, which generates each one once. The keys reach only the git-ignored `.redmine/plugins.json`.
