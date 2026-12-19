import cloudflare from "@cloudflare/oxlint-config/vite-plus";
import { defineConfig } from "vite-plus";

export default defineConfig({
  staged: {
    "*": "vp check --fix",
  },
  fmt: {
    ignorePatterns: ["spec/redmine-openapi/**"],
  },
  lint: {
    extends: [cloudflare],
    env: cloudflare.env,
    ignorePatterns: cloudflare.ignorePatterns,
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: {
      "vite-plus/prefer-vite-plus-imports": "error",
      "quality/no-conditional-empty-object-spread": "off",
      "@nkzw/no-instanceof": "off",
      "no-empty": ["error", { allowEmptyCatch: true }],
    },
    overrides: [
      {
        files: ["packages/*/tests/**"],
        rules: {
          "unicorn/consistent-function-scoping": "off",
          "typescript/no-non-null-assertion": "off",
        },
      },
      {
        files: [
          "scripts/**",
          "packages/*/scripts/**",
          "packages/sdk/generator/**",
          "packages/*/examples/**",
          "packages/mcp/src/cli.ts",
        ],
        rules: { "no-console": "off" },
      },
      {
        // Examples are excerpted into the docs, where `process.env.X!` and a cast on what `rm.request`
        // returns read best.
        files: ["packages/*/examples/**"],
        rules: {
          "typescript/no-non-null-assertion": "off",
          "typescript/no-unsafe-type-assertion": "off",
        },
      },
      {
        files: ["packages/sdk/src/core/raw.ts", "packages/toolkit/src/json.ts"],
        rules: { "quality/no-unsafe-dictionary-type": "off" },
      },
      {
        files: ["packages/toolkit/src/api-keys.ts"],
        rules: { "quality/no-unknown-returns": "off" },
      },
      {
        files: [
          "packages/sdk/examples/access.ts",
          "packages/sdk/examples/architecture.ts",
          "packages/sdk/examples/versions.ts",
        ],
        rules: { "typescript/no-unsafe-call": "off" },
      },
    ],
    options: { typeAware: true, typeCheck: true },
  },
  test: {
    projects: ["packages/*"],
  },
  run: {
    cache: true,
    // Tasks rather than package.json scripts: `cache: true` would replay a script's output on a
    // second run and skip its side effects, such as the version bump or the publish.
    tasks: {
      changeset: { command: "changeset", cache: false },
      // Reads every Markdown file that git lists, which the cache cannot see as inputs.
      "docs:check": { command: "node scripts/check-docs.ts", cache: false },
      // changeset version leaves trailing spaces in multi-paragraph entries, which vp check rejects.
      "version-packages": {
        command: "changeset version && node scripts/sync-server-json.ts && vp fmt",
        cache: false,
      },
      release: { command: "vp run -r build && changeset publish", cache: false },
      evals: { command: "node packages/evals/src/cli.ts", cache: false },
      // Unused files, dependencies and exports, then src files and exports of the published packages
      // that only tests use. The first run hides config hints: knip calls the generator's "!" entry
      // redundant, because the gen script already makes it an entry, though not a production one.
      knip: {
        command:
          "knip --no-config-hints && knip --production --workspace packages/sdk --workspace packages/toolkit --workspace packages/mcp",
        cache: false,
      },
    },
  },
});
