// Adapted from oxlint-plugin-t3code, https://github.com/pingdotgg/t3code
// Copyright (c) 2026 T3 Tools Inc. MIT License: see LICENSE-t3code in this folder.
import rule from "../rules/require-suppression-reason.ts";
import { tester } from "./tester.ts";

const errors = [{ messageId: "missingReason" }];

tester.run("require-suppression-reason", rule, {
  valid: [
    {
      name: "a lint directive with a reason after --",
      code: "// oxlint-disable-next-line no-console -- the script reports to the terminal\nconsole.log(1);",
    },
    { name: "a block directive with a reason", code: "/* eslint-disable no-console -- a CLI */" },
    {
      name: "a directive under a comment that explains it",
      code: "// The CLI reports to the terminal.\n// eslint-disable-next-line no-console\nconsole.log(1);",
    },
    {
      name: "stacked directives under one explanation",
      code: "// The fixture is wrong on purpose.\n// @ts-expect-error\n// oxlint-disable-next-line no-unused-vars\nconst value: number = 'text';",
      filename: "fixture.ts",
    },
    {
      name: "a TypeScript directive followed by its description",
      code: "// @ts-expect-error the fixture passes a string on purpose\nconst count: number = 'text';",
      filename: "fixture.ts",
    },
    {
      name: "@ts-ignore with a reason after --",
      code: "// @ts-ignore -- the declaration file is wrong\nconst count: number = 'text';",
      filename: "fixture.ts",
    },
    {
      name: "a type test's @ts-expect-error with a description",
      code: "// @ts-expect-error a number is not a string\nconst text: string = 1;",
      filename: "packages/sdk/tests/types/inputs.test-d.ts",
    },
    {
      name: "@ts-nocheck with a reason after --",
      code: "// @ts-nocheck -- the file is copied from a JavaScript project\nconst count = 1;",
      filename: "fixture.ts",
    },
    { name: "an enable directive", code: "/* oxlint-enable no-console */" },
  ],
  invalid: [
    {
      name: "an oxlint directive without a reason",
      code: "// oxlint-disable-next-line no-console\nconsole.log(1);",
      errors,
    },
    {
      name: "an eslint line directive without a reason",
      code: "console.log(1); // eslint-disable-line no-console",
      errors,
    },
    { name: "a block directive without a reason", code: "/* eslint-disable no-console */", errors },
    {
      name: "a bare @ts-expect-error",
      code: "// @ts-expect-error\nconst count: number = 'text';",
      filename: "fixture.ts",
      errors,
    },
    {
      name: "a bare @ts-ignore",
      code: "// @ts-ignore\nconst count: number = 'text';",
      filename: "fixture.ts",
      errors,
    },
    {
      name: "a bare @ts-nocheck",
      code: "// @ts-nocheck\nconst count = 1;",
      filename: "fixture.ts",
      errors,
    },
    {
      name: "a @ts-expect-error with only a separator",
      code: "// @ts-expect-error --\nconst count: number = 'text';",
      filename: "fixture.ts",
      errors,
    },
    {
      name: "a bare @ts-expect-error in a type test",
      code: "// @ts-expect-error\nconst text: string = 1;",
      filename: "packages/sdk/tests/types/inputs.test-d.ts",
      errors,
    },
    {
      name: "an explanation separated by a blank line",
      code: "// The CLI reports to the terminal.\n\n// eslint-disable-next-line no-console\nconsole.log(1);",
      errors,
    },
  ],
});
