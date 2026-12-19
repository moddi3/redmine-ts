import rule from "../rules/no-low-value-comments.ts";
import { tester } from "./tester.ts";

const errors = [{ messageId: "lowValue" }];
const publicApi = [{ publicApi: ["tools/oxlint-plugin/tests/fixtures/index.ts"] }];
const longDoc = "/**\n * One.\n * Two.\n * Three.\n * Four.\n * Five.\n */";

tester.run("no-low-value-comments", rule, {
  valid: [
    {
      name: "a short comment that says why",
      code: "// Redmine skips an entry without a token.\nf();",
    },
    {
      name: "a license header",
      code: "/*\n * Copyright (c) 2026 Someone\n * Line two.\n * Line three.\n * Line four.\n * Line five.\n */\nf();",
    },
    { name: "prettier-ignore", code: "// prettier-ignore\nconst grid = [1,0,\n  0,1];" },
    {
      name: "a lint directive",
      code: "// oxlint-disable-next-line no-console -- a CLI\nconsole.log(1);",
    },
    {
      name: "a long comment with a link",
      code: "// One.\n// Two.\n// Three.\n// Four.\n// Five: https://www.rfc-editor.org/rfc/rfc6749\nf();",
    },
    {
      name: "a task marker with an issue link",
      code: "// TODO https://github.com/o/r/issues/1\nf();",
    },
    {
      name: "an issue number with a link",
      code: "// #12 at https://github.com/o/r/issues/12\nf();",
    },
    { name: "an issue in another tracker", code: "// Fixed upstream in vitejs/vite#12345.\nf();" },
    { name: "an issue number in a code span", code: "// Anchors look like `#123`.\nf();" },
    { name: "a JSDoc type in JavaScript", code: "/** @param {string} name the name */\nf();" },
    {
      name: "a JSDoc tag with a description",
      code: "/**\n * Reads it.\n * @param name the login, not the display name\n */\nfunction read(name: string) {}",
      filename: "fixture.ts",
    },
    {
      name: "a long JSDoc on an export of a public file",
      code: `${longDoc}\nexport function documented() {}`,
      filename: "api.ts",
      options: publicApi,
    },
    {
      name: "a long JSDoc on a member of an internal type in a public file",
      code: `interface Settings {\n  ${longDoc}\n  limit?: number;\n}\nexport type Options = Settings;`,
      filename: "api.ts",
      options: publicApi,
    },
  ],
  invalid: [
    { name: "a dashed banner", code: "// ----------\nf();", errors },
    { name: "a titled banner", code: "// ===== Setup =====\nf();", errors },
    ...["Arrange", "Act", "Assert", "given", "when:", "Then."].map((step) => ({
      name: `the step label ${step}`,
      code: `// ${step}\nf();`,
      filename: "fixture.test.ts",
      errors,
    })),
    ...["TODO", "FIXME", "XXX", "HACK"].map((marker) => ({
      name: `${marker} without a link`,
      code: `// ${marker}: tidy this\nf();`,
      errors,
    })),
    { name: "a bare issue number", code: "// Fixed in #123.\nf();", errors },
    { name: "commented-out code", code: "// const value = read();\nf();", errors },
    {
      name: "a banner with a link",
      code: "// ---------- https://example.com ----------\nf();",
      errors,
    },
    {
      name: "commented-out code with a link",
      code: '// await fetch("https://api.example.com/x");\nf();',
      errors,
    },
    {
      name: "a comment that repeats the next name",
      code: "// Parse config\nfunction parseConfig() {}",
      errors,
    },
    {
      name: "a JSDoc type in TypeScript",
      code: "/** @param {string} name the login */\nfunction read(name: string) {}",
      filename: "fixture.ts",
      errors,
    },
    {
      name: "an empty JSDoc tag",
      code: "/**\n * Reads it.\n * @returns\n */\nfunction read() {}",
      errors,
    },
    {
      name: "five // lines",
      code: "// One.\n// Two.\n// Three.\n// Four.\n// Five.\nf();",
      errors,
    },
    { name: "a five-line block", code: `${longDoc}\nf();`, errors },
    {
      name: "a long JSDoc on an export of a file the entries do not re-export",
      code: `${longDoc}\nexport function undocumented() {}`,
      filename: "internal.ts",
      options: publicApi,
      errors,
    },
    {
      name: "a long // comment in a public file",
      code: "// One.\n// Two.\n// Three.\n// Four.\n// Five.\nexport const documented = 1;",
      filename: "api.ts",
      options: publicApi,
      errors,
    },
  ],
});
