import cloudflare from "@cloudflare/oxlint-config/vite-plus";
import { defineConfig } from "vite-plus";

export default defineConfig({
  staged: {
    "*": "vp check --fix",
  },
  fmt: {
    ignorePatterns: ["spec/redmine-openapi/**", ".audit/arena/**"],
  },
  lint: {
    extends: [cloudflare],
    env: cloudflare.env,
    ignorePatterns: [...cloudflare.ignorePatterns, ".audit/**"],
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: {
      "vite-plus/prefer-vite-plus-imports": "error",
      curly: "off",
      "@typescript-eslint/array-type": "off",
      "typescript/no-unsafe-type-assertion": "off",
      "unicorn/numeric-separators-style": "off",
      "typescript/no-unsafe-call": "off",
      "typescript/no-non-null-assertion": "off",
      "quality/no-unsafe-dictionary-type": "off",
      "unicorn/consistent-function-scoping": "off",
      "quality/no-conditional-empty-object-spread": "off",
      "quality/no-known-value-widening": "off",
      "import/consistent-type-specifier-style": "off",
      "no-console": "off",
      "unicorn/catch-error-name": "off",
      "typescript/no-unnecessary-type-assertion": "off",
      "quality/no-unknown-returns": "off",
      "no-promise-executor-return": "off",
      "quality/no-chained-type-assertions": "off",
      "typescript/no-unsafe-return": "off",
      "unicorn/prefer-string-replace-all": "off",
      "@nkzw/no-instanceof": "off",
      "quality/no-array-filter-map": "off",
      "typescript/no-unsafe-assignment": "off",
      "typescript/no-unsafe-member-access": "off",
      "quality/no-object-parameters": "off",
      "unicorn/prefer-string-raw": "off",
      "import-x/no-namespace": "off",
      "typescript/consistent-type-imports": "off",
      "unicorn/prefer-import-meta-properties": "off",
      "unicorn/prefer-set-has": "off",
      "typescript/no-explicit-any": "off",
      "no-empty": "off",
      "unicorn/prefer-top-level-await": "off",
      "typescript/use-unknown-in-catch-callback-variable": "off",
      "typescript/no-unsafe-argument": "off",
      "no-regex-spaces": "off",
      "unicorn/prefer-at": "off",
      "object-shorthand": "off",
      "no-undef": "off",
      "@typescript-eslint/no-misused-promises": "off",
      "typescript/switch-exhaustiveness-check": "off",
    },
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
      "version-packages": { command: "changeset version && vp fmt", cache: false },
      release: { command: "vp run -r build && changeset publish", cache: false },
    },
  },
});
