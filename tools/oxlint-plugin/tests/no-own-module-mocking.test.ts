// Adapted from anti-slop, https://github.com/dmmulroy/anti-slop
// Copyright (c) 2026 Dillon Mulroy. MIT License: see LICENSE-anti-slop in this folder.
import rule from "../rules/no-own-module-mocking.ts";
import { tester } from "./tester.ts";

const errors = [{ messageId: "ownModule" }];
const vi = 'import { vi } from "vite-plus/test";\n';

tester.run("no-own-module-mocking", rule, {
  valid: [
    {
      name: "a platform module",
      code: `${vi}vi.mock("node:dns", async (importOriginal) => ({ ...(await importOriginal()) }));`,
    },
    { name: "a third-party module", code: `${vi}vi.mock("fast-check");` },
    { name: "a third-party scoped module", code: `${vi}vi.doMock("@modelcontextprotocol/sdk");` },
    { name: "a spy on an object", code: `${vi}vi.spyOn(store, "save");` },
    { name: "a local object named vi", code: 'const vi = { mock() {} };\nvi.mock("./store.ts");' },
    {
      name: "a vi imported from a helper",
      code: 'import { vi } from "./helpers.ts";\nvi.mock("./store.ts");',
    },
  ],
  invalid: [
    { name: "a relative module", code: `${vi}vi.mock("../../src/generated/ops.ts");`, errors },
    { name: "a # import", code: `${vi}vi.mock("#validator", () => ({}));`, errors },
    { name: "a workspace package", code: `${vi}vi.mock("@redmine-ts/sdk");`, errors },
    { name: "vi.doMock", code: `${vi}vi.doMock("./wire.ts");`, errors },
    {
      name: "a typed import() specifier",
      code: `${vi}vi.mock(import("../../../sdk/src/core/wire.ts"), async (importOriginal) => importOriginal());`,
      errors,
    },
    { name: "a computed member", code: `${vi}vi["mock"]("./store.ts");`, errors },
    { name: "a template literal", code: `${vi}vi.mock(\`./store.ts\`);`, errors },
    {
      name: "vi renamed on import",
      code: 'import { vi as test } from "vite-plus/test";\ntest.mock("./store.ts");',
      errors,
    },
    {
      name: "vi from vitest",
      code: 'import { vi } from "vitest";\nvi.mock("./store.ts");',
      errors,
    },
    { name: "a global vi", code: 'vi.mock("./store.ts");', errors },
    { name: "a specifier the rule cannot read", code: `${vi}vi.mock(path);`, errors },
  ],
});
