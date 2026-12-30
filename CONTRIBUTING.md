# Contributing

This guide covers the local setup, the checks a change must pass, and the conventions of this repository. [docs/releasing.md](docs/releasing.md) covers how a merged change reaches npm.

## Set up the repository

You need Node 22.18 or later and the [Vite+](https://viteplus.dev) CLI, `vp`, on your `PATH`. Every command in this repository goes through `vp`. `mise.toml` pins its version, so with [mise](https://mise.jdx.dev), run `mise install`. Contract tests also need Docker.

```sh
vp install
```

Run `vp install` again after you pull changes.

## Run the checks

Run these from the repository root:

| Command             | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vp check`          | Checks formatting, lints, and typechecks everything, including the SDK's type tests and every package's `examples/`.                                                                                                                                                                                                                                                                                                                                |
| `vp run docs:check` | Checks that every link and anchor in the Markdown resolves, that package READMEs link by absolute URL, that every code fence names its language, and that every path in the tables of `AGENTS.md` exists.                                                                                                                                                                                                                                           |
| `vp run knip`       | Runs [knip](https://knip.dev) twice: for unused files, dependencies, and exports, then for files and exports in a published package's `src/` that only tests use.                                                                                                                                                                                                                                                                                   |
| `vp run deps:check` | Runs [dependency-cruiser](https://github.com/sverweij/dependency-cruiser) with the rules in `.dependency-cruiser.mjs`, which check the package boundaries that the [architecture](docs/architecture.md) page states. `scripts/check-deps.ts` also fails when a tracked source file under `packages/` goes uncruised, when a rule's path matches no module, and when `tsconfig.depcruise.json` disagrees with the packages' `exports` and `imports`. |
| `vp run -r test`    | Runs the unit and generator tests of every package. Contract tests skip when no server is up.                                                                                                                                                                                                                                                                                                                                                       |
| `vp run -r build`   | Builds every package. Each build runs publint and Are the Types Wrong and fails on any issue.                                                                                                                                                                                                                                                                                                                                                       |
| `vp run ready`      | Runs the six commands above. It builds before it tests, because the MCP HTTP tests start the built CLI.                                                                                                                                                                                                                                                                                                                                             |

The lint rules come from [`@cloudflare/oxlint-config`](https://github.com/cloudflare/oxlint-config), set up in the root `vite.config.ts`. The project turns rules off or narrows them there under `lint.rules` and `lint.overrides`.

The repository's own rules live in `tools/oxlint-plugin/`: a suppression says why after `--`, and a comment says what the code cannot, in four lines or fewer, unless it is a license, links its source, or is JSDoc on the public API.

In the unit tests and `tools/*/tests`, three more of these rules keep the suite fast and stable under load. A test drives time with `vi.useFakeTimers()` or waits for an event, and it bounds work by a count of operations, not by elapsed time. A test reaches our modules through the public API, not `vi.mock`. A test needs no timeout of its own, unless a comment on the line above says why or it imports the timeout from a shared helper. A skipped test says why on the line above.

A published package's `src/` exports nothing only for its tests. A test reaches the code through the public API, such as `createRedmine`, `createRedmineTools`, or the server.

A new test fails on a bug a user would hit. A test that only restates the types, a mock's arguments, or a message copied from `src` catches none. Assert the part of a message that matters with `toContain`, and a message the docs quote in full with `toBe`. These always keep their tests: access-mode refusals, API key hiding, OAuth, the journal write guard, text ranges and hashes, the result budget, the docs excerpt and import checks, the contract, type, property and oracle tests, and the regression test of each fixed bug.

[tsrs](https://github.com/oxc-project/tsrs) runs the type check, the type-aware lint rules, and the declaration emit of every build. The repository installs no `typescript` package, so editors do not find a workspace TypeScript on their own. On macOS and Linux, in VS Code, install the TypeScript 7 extension (`TypeScriptTeam.native-preview`) and set `"js/ts.experimental.useTsgo": true` and `"js/ts.tsdk.path": "./node_modules/tsrs/tsdk"` in the workspace settings. Other editors run `node_modules/.bin/tsrs --lsp --stdio` as the language server.

`vp check --fix` formats the files it can. A pull request is ready for review when `vp run ready` passes.

`vp run` caches results by input files. To force a rerun, as CI does, add `--no-cache`, for example `vp run --no-cache -r test`.

The property tests, which use [fast-check](https://fast-check.dev), try 1000 inputs each from a fixed seed. `PROPERTY_RUNS` sets the number of inputs, and `PROPERTY_SEED` sets the seed. `PROPERTY_SEED=random` picks one at random. A failing property prints its seed and the smallest input it found. To rerun it, pass that seed with the same number of runs, for example `PROPERTY_SEED=1234 vp test text-range` in `packages/toolkit`. The weekly workflow runs them with 10,000 inputs and a random seed.

Three oracle tests check stateful code against a reference model, a plain in-memory version written from the docs. `grant-store.oracle.test.ts` and `upload-links.oracle.test.ts` in `packages/mcp/tests/unit/` cover the OAuth grants and the upload links. `engine.oracle.test.ts` in `packages/sdk/tests/unit/` covers the request limit, retries, and cancellation. Each one generates histories of operations with fast-check's `fc.commands`, runs each history against the code and the reference model, and fails at the first answer that differs. Each one also counts the histories that reach each state its laws are about, such as a reused code or a full request limit, and fails when a state goes unreached. That check runs only at the default number of runs or more, because fewer runs miss states with no bug. They take `PROPERTY_RUNS` and `PROPERTY_SEED` like the property tests, with fewer runs each, and their time limit grows with `PROPERTY_RUNS`. A failing oracle test prints its seed and the shortest history it found, and an unreached state prints the seed and `PROPERTY_RUNS`. To rerun it, pass that seed with the same number of runs, for example `PROPERTY_SEED=1234 vp test engine.oracle` in `packages/sdk`. The weekly property job runs them with ten times the runs and a random seed.

`vp run mutation` runs [StrykerJS](https://stryker-mutator.io) mutation testing over five modules: `text-range.ts`, `workflows/text-units.ts`, `result-budget.ts` and `api-keys.ts` in `packages/toolkit/src/`, and `core/listing.ts` in `packages/sdk/src/`. Each mutant runs against the tests of every package, so run `vp run -r build` first. `MUTATION_MODULE=listing vp run mutation` runs one module and fails when its score falls below the floor in `stryker.config.mjs`. Stryker writes the mutants into the source files and restores them when it exits, so leave the checkout alone until the run ends. If a run is killed hard, by a second Ctrl-C or a crash, the mutated file stays in `src` and the original is in `.stryker-tmp/backup-*/`; copy it back from there, which keeps your uncommitted edits. The reports land in `reports/mutation/`.

To measure the MCP tool listing, run `vp run listing-size [selection...]` in `packages/mcp`. It prints the bytes of `tools/list` for each access mode, in total and for output schemas, input schemas, and descriptions. Each selection is a `REDMINE_MCP_TOOLS` value, such as `issues,wiki`. Without one, it measures every tool and a few default selections. It pins Redmine 7.0, an admin key, and no files directory.

## Run the contract tests

Contract tests run the packages against real Redmine servers in Docker: Redmine 7.0, Redmine 6.1, and Redmine 7.0 under a `/redmine` subpath. Pull the images once with `docker compose -f docker/compose.yaml pull`, as CI does.

1. From the repository root, start and seed the servers:

   ```sh
   node scripts/redmine-env.ts up
   ```

   The script prints `ready and seeded` for each server, then `wrote` with the path of `.redmine/env.json`, which the tests read.

2. In `packages/sdk`, run `vp run --no-cache test:contract`.
3. From the repository root, run `vp run -r build`. The MCP contract tests start the built CLI.
4. In `packages/toolkit` and then in `packages/mcp`, run `vp run --no-cache test:contract`.
5. From the repository root, remove the containers and all their data:

   ```sh
   node scripts/redmine-env.ts down
   ```

Contract tests fail when the servers are not up. `node scripts/redmine-env.ts smoke` runs a REST sanity check against every server. Use `node scripts/redmine-env.ts up` instead of `vp run redmine:up`. Docker state is not an input of the `vp run` cache, so after Docker restarts, `vp run redmine:up` can replay an old success and start nothing. [docker/README.md](docker/README.md) lists the ports, the seeded users and projects, and the timings.

The plugin contract tests run the toolkit's RedmineUP Checklists support against Redmine 6.1 and 7.0 with the plugin installed. Start those servers with `node scripts/redmine-plugins.ts up`, run `vp run --no-cache test:plugins` in `packages/toolkit`, and remove them with `node scripts/redmine-plugins.ts down`. They use their own Compose project and `.redmine/plugins.json`, so they never touch the servers above. [Test plugins on Redmine 6.1 and 7.0](docker/README.md#test-plugins-on-redmine-61-and-70) describes them.

## Regenerate the SDK

The generator in `packages/sdk/generator/` reads the vendored spec in `spec/redmine-openapi/` and writes the SDK's types, operations, namespaces, and catalog to `packages/sdk/src/generated/`. Never edit `src/generated/` by hand. Change the generator instead, and run these commands from `packages/sdk`:

| Command            | What it does                                                                                 |
| ------------------ | -------------------------------------------------------------------------------------------- |
| `vp run gen`       | Regenerates `src/generated/` from `spec/redmine-openapi/*.yaml` and prints the drift report. |
| `vp run gen:check` | Regenerates in memory and fails if the committed `src/generated/` differs. CI runs it.       |

`packages/sdk/generator/overlay.ts` holds every decision this SDK makes about the spec: names, hidden operations, and descriptions that are wrong for an older supported release. Report a wrong field or operation upstream, at [d-yoshi/redmine-openapi/issues](https://github.com/d-yoshi/redmine-openapi/issues). [spec/README.md](spec/README.md) explains how to update the vendored copy.

## Add a Redmine version

These steps use 7.1 as the example. Adding a version is a minor release, and nobody has to change an import.

1. Vendor the pinned spec tag with `spec/fetch.sh 7.1.0-r1`. Pin an exact tag, because the spec's revisions can contain breaking fixes.
2. In `packages/sdk`, run `vp run gen`. The version list comes from the spec file names, so `7.1` appears in `VERSIONS` without other edits.
3. Read the drift report that `vp run gen` prints. It lists added operations, schemas, properties, and enum values. A non-additive change, such as a changed type, a removed property or a removed enum value, fails generation until you record a decision in `packages/sdk/generator/overlay.ts`.
4. From the repository root, run `node scripts/catalog-diff.ts origin/main`. It lists every operation and every input or output field that changed for SDK callers and MCP tools. Write both changesets from that list.
5. Add a `redmine:7.1` service to `docker/compose.yaml` and add it to `servers` in `scripts/redmine-env.ts`.
6. Map the new server key to its version where the tests read it: `packages/sdk/tests/contract/env.ts`, `packages/toolkit/tests/contract/env.ts`, `packages/mcp/tests/contract/servers.ts`, and `scripts/runtime-smoke.mjs`. Today, each file maps every key that does not start with `6.1` to `7.0`.
7. Run the contract tests as [Run the contract tests](#run-the-contract-tests) describes.

Dropping a version that reached end of life is a major release.

## Update the MCP listing snapshot

`packages/mcp/tests/unit/listing.test.ts` compares the server's answers to `initialize`, `tools/list`, and `resources/templates/list` with the files in `packages/mcp/tests/listing/`. When you change a tool, a description, or the instructions on purpose, run `UPDATE_LISTING=1 vp test listing.test` in `packages/mcp`, then `vp check --fix`, and commit the changed files with the change.

## Write commits and changesets

- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org) in the form `type(scope): subject`, such as `fix(sdk): retry 503 on GET only`. The `commit-msg` hook in `.vite-hooks/` rejects any other first line.
- A user-facing change to a published package needs a changeset. Run `vp run changeset` and commit the file it writes. A change to a package README needs a `patch` changeset, because npm shows the README of the last release. A change only to tests, CI, or other documentation needs none. CI fails a pull request that changes a published package's `src/` and adds no changeset. A refactor with no visible effect takes the `no-release` label instead. [docs/releasing.md](docs/releasing.md#add-a-changeset-to-your-change) explains how to pick the bump.

## Lint the workflows

CI lints `.github/workflows/` with [arbitre](https://github.com/jdx/arbitre), formerly jactionlint, which runs actionlint's checks plus security and pinning rules. Every action is pinned to a commit SHA, and Dependabot updates the pins after a 7-day cooldown. To run it locally, use `docker run --rm -v "$PWD:/repo" -w /repo ghcr.io/jdx/arbitre:3.1.0`, or `mise use arbitre` and then `arbitre`. `arbitre --online --fix` pins a newly added action.

## Update the docs with your change

A pull request that changes what users see also updates the pages that describe it. That covers behavior, defaults, limits, flags, environment variables, errors, tools, and public types.

1. Find the pages. [AGENTS.md](AGENTS.md#find-where-a-task-starts) maps each source area to the pages that describe it. Then search the docs for each name and number you changed:

   ```sh
   rg -n '<name>' README.md packages/*/README.md packages/mcp/docs docs
   ```

2. Update every page that states the old behavior. Each fact has one home, and other pages link to it, as [the style guide](docs/style-guide.md#keep-one-home-for-each-fact) describes.
3. If a package README changed, add a `patch` changeset, as [Write commits and changesets](#write-commits-and-changesets) describes.
4. Run `vp run docs:check` and `vp test readme.test docs.test`.
5. In the pull request description, list the pages you changed, or say why no page needed a change.

The docs are done when both checks pass and the search finds no page that still states the old behavior.

## Keep the code on the pages compiling

Two tests keep the code on the pages compiling, and `vp check` typechecks the examples they read:

- `packages/sdk/tests/unit/readme.test.ts` requires every `ts` block in the root README, the SDK README, `docs/architecture.md`, and each page in `docs/sdk/` to be an exact excerpt of a file in `packages/sdk/examples/`. It also requires the namespace table in `docs/sdk/reference.md` to match the client.
- `packages/mcp/tests/unit/docs.test.ts` requires the same of the MCP README and each page in `docs/mcp/`, against `packages/mcp/examples/`. The Bun and Workers examples there have their own `tsconfig.json`, which loads the Bun or Workers types.
- `packages/toolkit/tests/unit/docs.test.ts` requires the same of the toolkit README and each page in `docs/toolkit/`, against `packages/toolkit/examples/`.

To change an example, change the example file first, then copy the lines into the page. To run both tests, run `vp test readme.test docs.test` from the repository root. `vp run docs:check` finds broken links and anchors, and code fences without a language. [The documentation style guide](docs/style-guide.md) covers page types, links, and wording.

## Find the design record

- [docs/architecture.md](docs/architecture.md) explains the design and why it is this way.
