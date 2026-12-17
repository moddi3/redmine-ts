# Vendored Redmine OpenAPI spec

`redmine-openapi/` holds pinned copies of [redmine-openapi](https://github.com/d-yoshi/redmine-openapi) by [d-yoshi](https://github.com/d-yoshi), an unofficial OpenAPI description of the Redmine REST API. Its MIT license is in [redmine-openapi/LICENSE](redmine-openapi/LICENSE) and applies to the YAML files in that directory.

| File            | Upstream tag | OpenAPI version | Redmine version it describes |
| --------------- | ------------ | --------------- | ---------------------------- |
| `6.1.7-r2.yaml` | `6.1.7-r2`   | 3.0.3           | 6.1                          |
| `7.0.4-r4.yaml` | `7.0.4-r4`   | 3.1.2           | 7.0                          |

The files are byte-for-byte copies of the upstream tags. The generator in `packages/sdk/generator/` reads every file here, takes the Redmine version from the file name, and merges them into one superset. It reads OpenAPI 3.0 and 3.1, and `parseSpec` in `packages/sdk/generator/spec.ts` rewrites both into one form before the merge. Edit nothing in `redmine-openapi/` by hand: a fix belongs upstream, and a decision about this SDK's surface belongs in `packages/sdk/generator/overlay.ts`.

## Updating

Upstream revisions can contain breaking fixes, so always pin an exact tag, never a branch.

1. Run `spec/fetch.sh <tag>`, for example `spec/fetch.sh 7.1.0-r1`. To replace a revision of a version already vendored, delete the old file in the same change.
2. Refresh the license if upstream changed it: `curl -sfL -o spec/redmine-openapi/LICENSE https://raw.githubusercontent.com/d-yoshi/redmine-openapi/<tag>/LICENSE`.
3. In `packages/sdk`, run `vp run gen` and read the drift report it prints.
4. From the repository root, run `node scripts/catalog-diff.ts origin/main`. It lists every operation added or removed and every input or output field whose type, enum or requiredness changed. Write the changesets for `@redmine-ts/sdk` and `@redmine-ts/mcp` from that list, and leave nothing in it out. Descriptions are not in the list, so add any description that changes what a caller gets.
5. Update the table above.
