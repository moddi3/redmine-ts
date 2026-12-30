# Agent guide

This repository holds three npm packages. `@redmine-ts/sdk` in `packages/sdk` is a typed client for the Redmine REST API. `@redmine-ts/toolkit` in `packages/toolkit` builds the Redmine tools for a model on it. `@redmine-ts/mcp` in `packages/mcp` is an MCP server that serves those tools. [CONTRIBUTING.md](CONTRIBUTING.md) is the full contributor guide. This page maps tasks to the files that own them and to the pages that describe them, and it lists the checks to run before you hand work back. Claude Code 2.1.277 and later, Codex, and other agents read this file directly.

## Rules

- Commit messages follow Conventional Commits (`type(scope): subject`, such as `feat(sdk): add conflict kind` or `chore(audit): log decisions`). `.vite-hooks/commit-msg` rejects anything else.
- A user-facing change to a published package needs a changeset, written with `vp run changeset`. A change to a package README needs a `patch` changeset, because npm shows the README of the last release. A change only to tests, CI, or other documentation needs none. CI fails a pull request that changes a published package's `src/` and adds no changeset. A refactor with no visible effect takes the `no-release` label instead. [docs/releasing.md](docs/releasing.md#add-a-changeset-to-your-change) holds the rule.
- Export nothing from a published package's `src/` only for tests. Test through the public API instead. `vp run knip` fails on such an export.
- Never edit `packages/sdk/src/generated/` by hand. Change `packages/sdk/generator/` and run `vp run gen` in `packages/sdk`.
- Every `ts` block in `README.md`, `packages/sdk/README.md`, `docs/architecture.md`, and `docs/sdk/` is an exact excerpt of a file in `packages/sdk/examples/`. Every `ts` block in `packages/mcp/README.md` and `docs/mcp/` is an exact excerpt of a file in `packages/mcp/examples/`. Every `ts` block in `packages/toolkit/README.md` and `docs/toolkit/` is an exact excerpt of a file in `packages/toolkit/examples/`. Change the example first, then copy the lines.
- Update the docs with the code. A change to behavior, a default, a limit, a flag, an environment variable, an error, a tool, or a public type updates the pages that describe it. Make that update in the same pull request. To find those pages, start from the "Described in" column below, then search the docs for each name and number you changed: `rg -n '<name>' README.md packages/*/README.md packages/mcp/docs docs`. When no page needs a change, say so when you hand the work back.
- Update the [roadmap](docs/roadmap.md) with the code: its status row and its section for what the change finishes or starts.
- A change to the tools reruns `vp run listing-size` in `packages/mcp` and updates [Listing size](docs/mcp/tools.md#listing-size). Other pages link there instead of repeating its numbers.
- Write documentation as [docs/style-guide.md](docs/style-guide.md) describes.
- `vp check` runs the comment and suppression rules in `tools/oxlint-plugin/`. A suppression ends with ` -- <reason>`, and a comment keeps only what the code cannot say.
- In unit tests and `tools/*/tests`, those rules forbid real time, a `vi.mock` of our own modules, and a per-test timeout unless a comment on the line above says why or the timeout comes from a shared helper. Use fake timers or an event, and pass a fake through the public API. A skipped test says why on the line above.
- A swallowed error needs a one-line reason inside the `catch`.
- `vp run deps:check` checks the package boundaries with the dependency-cruiser rules in `.dependency-cruiser.mjs`. A new boundary in `docs/architecture.md` gets a rule there.

## Find where a task starts

### SDK

| Task                                                     | Start in                                     | Described in                                                                                                                                                                          |
| -------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fetch, timeouts, the concurrency limit, and retries      | `packages/sdk/src/core/engine.ts`            | [Set retries, timeouts, and concurrency](docs/sdk/configuration.md#set-retries-timeouts-and-concurrency)                                                                              |
| Planning a request and reading its response              | `packages/sdk/src/core/wire.ts`              | [Handle errors](docs/sdk/errors.md), [Which failures the client retries](docs/sdk/configuration.md#which-failures-the-client-retries), [Call shape](docs/sdk/reference.md#call-shape) |
| Filters under `where`, and pagination                    | `packages/sdk/src/core/listing.ts`           | [Read data](docs/sdk/queries.md)                                                                                                                                                      |
| Uploads and downloads                                    | `packages/sdk/src/core/files.ts`             | [Create and update records](docs/sdk/writes.md)                                                                                                                                       |
| Acting as another user                                   | `packages/sdk/src/core/impersonation.ts`     | [Act as another user](docs/sdk/configuration.md#act-as-another-user)                                                                                                                  |
| Response fixes that `normalize: false` turns off         | `packages/sdk/src/core/quirks.ts`            | [Journals come oldest first](docs/sdk/queries.md#journals-come-oldest-first), [Architecture](docs/architecture.md)                                                                    |
| Config, auth, and access modes                           | `packages/sdk/src/core/config.ts`            | [Configure the client](docs/sdk/configuration.md)                                                                                                                                     |
| Error kinds                                              | `packages/sdk/src/core/errors.ts`            | [Handle errors](docs/sdk/errors.md)                                                                                                                                                   |
| The client and its hand-written methods                  | `packages/sdk/src/redmine.ts`                | [SDK reference](docs/sdk/reference.md)                                                                                                                                                |
| Generated types, operations, namespaces, and the catalog | `packages/sdk/generator/`, then `vp run gen` | [Namespaces](docs/sdk/reference.md#namespaces), which a test compares with the client                                                                                                 |
| Names, hidden operations, and fixes to the spec          | `packages/sdk/generator/overlay.ts`          | [SDK reference](docs/sdk/reference.md), [Architecture](docs/architecture.md)                                                                                                          |

### Toolkit

| Task                                                                     | Start in                                                                    | Described in                                                                                                                    |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `createRedmineTools`, `call`, `readText`, and the exports of the package | `packages/toolkit/src/tool-layer.ts`                                        | [Use the Redmine tools in your own agent](docs/toolkit/tools.md)                                                                |
| Tools built from the SDK catalog                                         | `packages/toolkit/src/catalog-tools.ts`                                     | [MCP tools](docs/mcp/tools.md)                                                                                                  |
| Hand-written workflow tools                                              | `packages/toolkit/src/tools/`                                               | [Workflow tools in detail](docs/mcp/workflow-tools.md), [MCP tools](docs/mcp/tools.md#workflow-tools)                           |
| Which tools are listed, and the instructions                             | `packages/toolkit/src/tool-layer.ts`                                        | [Which tools the server lists](docs/mcp/tools.md#which-tools-the-server-lists), [Compatibility](docs/compatibility.md)          |
| Tool groups and the `tools` option                                       | `packages/toolkit/src/tool-groups.ts`                                       | [Choose tools by group](docs/mcp/tools.md#choose-tools-by-group)                                                                |
| Result size limits                                                       | `packages/toolkit/src/result-budget.ts`                                     | [Result size](docs/mcp/tools.md#result-size), [Check settings](docs/toolkit/tools.md#check-settings-before-you-build-the-tools) |
| Hiding API keys in results                                               | `packages/toolkit/src/api-keys.ts`                                          | [API keys](docs/mcp/security.md#api-keys)                                                                                       |
| The JSON Schema validators, per runtime                                  | `packages/toolkit/src/validator/`                                           | [What `call` returns](docs/toolkit/tools.md#what-call-returns)                                                                  |
| `localFiles`, the files directory on Node and Bun                        | `packages/toolkit/src/tools/files-dir.ts`                                   | [Give the tools a files directory](docs/toolkit/tools.md#give-the-tools-a-files-directory)                                      |
| The `/workflows` entry: `createLookups` and `resolveIssueUpdate`         | `packages/toolkit/src/workflows.ts`, then `packages/toolkit/src/workflows/` | [Resolve an issue update by name](docs/toolkit/tools.md#resolve-an-issue-update-by-name)                                        |

### MCP server

| Task                                                         | Start in                                                                           | Described in                                                                                                           |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| How the server lists and calls the toolkit's tools           | `packages/mcp/src/server.ts`                                                       | [Which tools the server lists](docs/mcp/tools.md#which-tools-the-server-lists), [Compatibility](docs/compatibility.md) |
| CLI flags and environment variables                          | `packages/mcp/src/config.ts`                                                       | [MCP server settings](docs/mcp/configuration.md)                                                                       |
| The HTTP handler and its security defaults                   | `packages/mcp/src/http.ts`                                                         | [HTTP server reference](docs/mcp/http-server.md), [limits.md](packages/mcp/docs/limits.md)                             |
| OAuth sign-in, tokens, and the grant store                   | `packages/mcp/src/oauth/`                                                          | [OAuth sign-in](docs/mcp/authentication.md), [Run a shared server](docs/mcp/http-and-oauth.md)                         |
| The `redmine://` resources, `redmine://issues/{id}` included | `packages/toolkit/src/resources.ts`, registered in `packages/mcp/src/resources.ts` | [Read an issue as a resource](docs/mcp/workflow-tools.md#read-an-issue-as-a-resource)                                  |

### Repository

| Task                         | Start in                                                 |
| ---------------------------- | -------------------------------------------------------- |
| Docker contract-test servers | `docker/compose.yaml` and `scripts/redmine-env.ts`       |
| Docker Redmines with plugins | `docker/plugins/` and `scripts/redmine-plugins.ts`       |
| Add a Redmine version        | [CONTRIBUTING.md](CONTRIBUTING.md#add-a-redmine-version) |
| The vendored spec            | `spec/` and [spec/README.md](spec/README.md)             |
| Releases                     | [docs/releasing.md](docs/releasing.md)                   |
| CI                           | `.github/workflows/`                                     |
| User documentation           | `docs/`, indexed in [docs/README.md](docs/README.md)     |
| Design decisions             | [docs/architecture.md](docs/architecture.md)             |
| Agent evals                  | `packages/evals/src/` and [docs/evals.md](docs/evals.md) |

## Run the checks

Run these from the repository root unless the table says otherwise. [Run the checks](CONTRIBUTING.md#run-the-checks) explains each command.

| Change                          | Run                                                                                      |
| ------------------------------- | ---------------------------------------------------------------------------------------- |
| Any change                      | `vp check`                                                                               |
| Code                            | `vp run ready`                                                                           |
| Documentation only              | `vp check`, `vp run docs:check`, `vp test readme.test docs.test`, and `git diff --check` |
| The generator or the overlay    | `vp run gen:check` in `packages/sdk`                                                     |
| Behavior against a real Redmine | The contract tests in [CONTRIBUTING.md](CONTRIBUTING.md#run-the-contract-tests)          |

While you work, run `vp test --changed` or `vp test related <files>` for the files you touched; CI runs the full suite. Both follow imports across the packages, so a toolkit change also runs the mcp tests that reach it. Neither runs a test that reads files instead of importing them, such as the docs tests over the examples or the import checks over `src`, so after you change an example, a README, or which modules import which, run that package's full suite.

`vp check --fix` formats what it can. `vp run` caches results by input files, so add `--no-cache` to force a rerun. A change to documentation alone needs no Docker servers.

<!--VITE PLUS START-->

# Using Vite+, the Unified Toolchain for the Web

This project is using Vite+, a unified toolchain built on top of Vite, Rolldown, Vitest, tsdown, Oxlint, Oxfmt, and Vite Task. Vite+ wraps runtime management, package management, and frontend tooling in a single global CLI called `vp`. Vite+ is distinct from Vite, and it invokes Vite through `vp dev` and `vp build`. Run `vp help` to print a list of commands and `vp <command> --help` for information about a specific command.

Docs are local at `node_modules/vite-plus/docs` or online at https://viteplus.dev/guide/.

## Built-in Commands vs Scripts

`vp <name>` runs a built-in command. `vp run <name>` runs a `package.json` script or a `vite.config.ts` task. Scripts cannot overwrite built-ins, so `vp dev` and `vp run dev` may do different things. Check `package.json` and `vite.config.ts` first, and run `vp run <name>` when the project defines a script or task with that name.

## Imports

Import `defineConfig` from `vite-plus` in `vite.config.ts`. Import test APIs (`describe`, `it`/`test`, `expect`, `vi`, hooks) from `vite-plus/test`, not from `vitest` or `@jest/globals`. A single `vite-plus` install provides them; `vp test` resolves its bundled Vitest 5 even if `vitest` is not in `package.json`, so run `tsc` and `vp lint` to catch leftover `vitest` imports that npm hoisting masks.

- Keep test configuration in the `test` block of `vite.config.ts` and remove `vitest.config.*` — Vitest loads `vitest.config.*` before `vite.config.ts` and ignores `test` settings in `vite.config.ts` while it exists.
- Custom matchers (`expect.extend`): declare methods directly on `interface Matchers<R extends void | Promise<void> = void | Promise<void>, T = unknown>` inside `declare module 'vite-plus/test'` with `import 'vite-plus/test'`. Keeping `declare module 'vitest'` requires a direct `vitest` dependency pinned to Vite+'s exact bundled version. Return `R` for synchronous matchers and `Promise<void>` for asynchronous matchers. Avoid legacy `Assertion<T>` declarations that return the received type, `unknown` or `any`. Keep generic defaults identical or `tsc` reports `TS2428`.
- Register jest-dom matchers with `import '@testing-library/jest-dom/vitest'` in a file listed in `test.setupFiles` or in each test file that uses them. The root entry targets Jest. For type checking, include the TypeScript setup file in `tsconfig.json` or add `@testing-library/jest-dom/vitest` to `compilerOptions.types`. The `types` entry loads declarations only. With jest-dom `<8` or `TS2428`/`TS2320` in `node_modules` `.d.ts` files, set `skipLibCheck: true` and verify matcher types in `.ts` files with `@ts-expect-error` probes. For global test types without a direct `vitest` dependency, use `"vite-plus/test/globals"` in `tsconfig.json` `types` instead of `"vitest/globals"`.
- Migrating from Jest? Follow `node_modules/vite-plus/docs/guide/migrate-jest.md`: `vp migrate` does not convert Jest tests or config. Move `jest.config.*` into `test` in `vite.config.ts` (merge `setupFiles` + `setupFilesAfterEnv` into `test.setupFiles`), convert `jest.*` to `vi` from `vite-plus/test`, rewrite `moduleNameMapper` aliases/extension regexes (anchor with `^.*` and absolute paths), remove `'jest'` from `tsconfig` `types`, and uninstall `jest`, `ts-jest`/`babel-jest`, `@types/jest`, and `jest-environment-*`.

## Running Scripts

Run TypeScript and JavaScript files with `vpx <file>`, for example `vpx ./scripts/seed.ts --dry-run`. It handles enums, decorators, JSX, and tsconfig `paths`, so do not add `tsx` or `ts-node` to run scripts. `vpx --watch <file>` reruns the file when a file it uses changes, in place of `tsx watch`. `vp node <file>` runs plain Node.js.

## Tool Versions

Run `vp toolchain` to show versions and relationships in the active Vite+
release. Add a tool name to select part of the graph. For example, run
`vp toolchain vite`. Use `--global` to ignore the local `vite-plus` package. Use
`vp why <package>` to show the package-manager dependency graph.

## Review Checklist

- [ ] Run `vp install` after pulling remote changes and before getting started.
- [ ] Run `vp check` and `vp test` to format, lint, type check and test changes.
- [ ] Check if there are `vite.config.ts` tasks or `package.json` scripts necessary for validation, run via `vp run <script>`.
- [ ] If setup, runtime, or package-manager behavior looks wrong, run `vp env doctor` and include its output when asking for help.

<!--VITE PLUS END-->
