// Adapted from oxlint-plugin-t3code, https://github.com/pingdotgg/t3code
// Copyright (c) 2026 T3 Tools Inc. MIT License: see LICENSE-t3code in this folder.
import rule from "../rules/no-unreasoned-test-timeout.ts";
import { tester } from "./tester.ts";

const timeout = [{ messageId: "timeout" }];
const skip = [{ messageId: "skip" }];

tester.run("no-unreasoned-test-timeout", rule, {
  valid: [
    { name: "a test with no timeout", code: 'it("reads", () => {});' },
    { name: "a describe with no timeout", code: 'describe("reads", () => {});' },
    { name: "a table of cases", code: 'it.each([1, 2])("reads %s", (value) => {});' },
    {
      name: "a timeout from a shared helper",
      code: 'import { timeout } from "../properties.ts";\nit("holds", () => {}, timeout);',
    },
    {
      name: "a timeout option from a shared helper",
      code: 'import { timeout } from "../properties.ts";\nit("holds", { timeout }, () => {});',
    },
    {
      name: "a timeout with a reason on the line above the test",
      code: '// Starts a real server and waits for its 5 s shutdown grace.\nit("drains", () => {}, 10_000);',
    },
    {
      name: "a timeout with a reason on the line above it",
      code: 'it(\n  "drains",\n  () => {},\n  // Starts a real server and waits for its 5 s shutdown grace.\n  10_000,\n);',
    },
    {
      name: "a timeout with a reason on its own line",
      code: 'it("drains", () => {\n  run();\n}, 10_000); // Waits for the 5 s shutdown grace.',
    },
    {
      name: "a skip with a reason",
      code: '// Root reads every file, so the unreadable file cannot exist.\nit.skipIf(isRoot)("refuses an unreadable file", () => {});',
    },
    {
      name: "a runIf with a reason",
      code: '// Runs only with UPDATE_LISTING=1, to rewrite the recorded answers.\ndescribe.runIf(UPDATE)("update", () => {});',
    },
    { name: "a waitFor timeout", code: "await vi.waitFor(() => {}, { timeout: 1000 });" },
    { name: "a helper that takes a function and a number", code: "listen({}, () => {}, 1000);" },
  ],
  invalid: [
    { name: "a numeric timeout", code: 'it("drains", () => {}, 5000);', errors: timeout },
    {
      name: "a timeout option last",
      code: 'test("drains", () => {}, { timeout: 5000 });',
      errors: timeout,
    },
    {
      name: "a timeout option first",
      code: 'test("drains", { timeout: 5000 }, () => {});',
      errors: timeout,
    },
    {
      name: "a timeout through .each",
      code: 'it.each([1])("drains %s", () => {}, 5_000);',
      errors: timeout,
    },
    {
      name: "a timeout through .concurrent",
      code: 'describe.concurrent("server", () => {}, 10_000);',
      errors: timeout,
    },
    {
      name: "a timeout from a local constant",
      code: 'const SLOW = 20_000;\nit("drains", () => {}, SLOW);',
      errors: timeout,
    },
    {
      name: "a comment inside the test body above the timeout",
      code: 'it("drains", () => {\n  // Reads the body.\n  run();\n}, 5000);',
      errors: timeout,
    },
    {
      name: "a reason separated by a blank line",
      code: '// Waits for the shutdown grace.\n\nit("drains", () => {}, 5000);',
      errors: timeout,
    },
    { name: "it.skip", code: 'it.skip("drains", () => {});', errors: skip },
    { name: "it.todo", code: 'it.todo("drains");', errors: skip },
    {
      name: "describe.skipIf",
      code: 'describe.skipIf(UPDATE)("answers", () => {});',
      errors: skip,
    },
    { name: "it.runIf", code: 'it.runIf(isRoot)("drains", () => {});', errors: skip },
    {
      name: "describe.runIf",
      code: 'describe.runIf(UPDATE)("update", () => {});',
      errors: skip,
    },
    { name: "test.skip.each", code: 'test.skip.each([1])("drains %s", () => {});', errors: skip },
  ],
});
