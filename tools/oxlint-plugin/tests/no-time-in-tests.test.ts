// Adapted from oxlint-plugin-t3code, https://github.com/pingdotgg/t3code
// Copyright (c) 2026 T3 Tools Inc. MIT License: see LICENSE-t3code in this folder.
import rule from "../rules/no-time-in-tests.ts";
import { tester } from "./tester.ts";

const errors = [{ messageId: "realTime" }];
const vi = 'import { vi } from "vite-plus/test";\n';
const sleep = "const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));\n";

tester.run("no-time-in-tests", rule, {
  valid: [
    {
      name: "a zero-delay timer that yields to the event loop",
      code: "await new Promise((resolve) => setTimeout(resolve, 0));",
    },
    {
      name: "a timer with no delay",
      code: "await new Promise((resolve) => setTimeout(resolve));",
    },
    { name: "setImmediate", code: "await new Promise((resolve) => setImmediate(resolve));" },
    {
      name: "node:timers/promises with no delay",
      code: 'import { setTimeout as delay } from "node:timers/promises";\nawait delay(0);',
    },
    {
      name: "a zero-delay setTimeout outside a Promise",
      code: "setTimeout(() => controller.abort(), 0);",
    },
    {
      name: "a setInterval with no delay",
      code: "const ticking = setInterval(tick);",
    },
    {
      name: "a zero-delay globalThis.setTimeout",
      code: "globalThis.setTimeout(() => controller.abort(), 0);",
    },
    {
      name: "a setTimeout outside a Promise under fake timers",
      code: `${vi}it("aborts", () => {\n  vi.useFakeTimers();\n  setTimeout(() => controller.abort(), 50);\n});`,
    },
    {
      name: "a setInterval under fake timers that fake setInterval",
      code: `${vi}it("ticks", () => {\n  vi.useFakeTimers({ toFake: ["setInterval"] });\n  setInterval(tick, 250);\n});`,
    },
    {
      name: "a globalThis.setTimeout under fake timers",
      code: `${vi}it("aborts", () => {\n  vi.useFakeTimers({ toFake: ["setTimeout"] });\n  globalThis.setTimeout(() => controller.abort(), 50);\n});`,
    },
    {
      name: "a helper that passes its delay parameter to setInterval, called with none",
      code: "function every(run, ms = 0) {\n  return setInterval(run, ms);\n}\nevery(tick);",
    },
    {
      name: "a setTimeout on an object of the test's own",
      code: "clock.setTimeout(() => controller.abort(), 50);",
    },
    {
      name: "a setTimeout of the test's own",
      code: "const setTimeout = (run) => run();\nawait new Promise((resolve) => setTimeout(resolve, 10));",
    },
    {
      name: "Date.now as a token's issue time",
      code: "const token = { iat: Math.floor(Date.now() / 1000) + 600 };",
    },
    {
      name: "Date.now compared as data, not as a duration",
      code: "expect(claims.exp).toBeGreaterThan(Date.now() / 1000);",
    },
    {
      name: "an elapsed time that is only logged",
      code: "const started = Date.now();\nrun();\nlog(Date.now() - started);",
    },
    {
      name: "a helper whose delay defaults to 0, called without one",
      code: "function handler(options = {}, slowMs = 0) {\n  return () => new Promise((resolve) => setTimeout(resolve, slowMs));\n}\nhandler({});",
    },
    {
      name: "a sleep helper called with no delay",
      code: `${sleep}await sleep(0);`,
    },
    {
      name: "an elapsed time under fake timers in the same test",
      code: `${vi}it("waits", async () => {\n  vi.useFakeTimers();\n  const started = Date.now();\n  await vi.advanceTimersByTimeAsync(1000);\n  expect(Date.now() - started).toBe(1000);\n});`,
    },
    {
      name: "an elapsed time under fake timers that fake only Date",
      code: `${vi}it("expires", () => {\n  vi.useFakeTimers({ toFake: ["Date"] });\n  const started = Date.now();\n  expect(Date.now() - started).toBe(0);\n});`,
    },
    {
      name: "a wait under fake timers from the describe's beforeEach",
      code: `${vi}${sleep}describe("gate", () => {\n  beforeEach(() => {\n    vi.useFakeTimers();\n  });\n  it("waits", async () => {\n    const waiting = sleep(1000);\n    await vi.advanceTimersByTimeAsync(1000);\n    await waiting;\n  });\n});`,
    },
    {
      name: "a wait under fake timers from the file's beforeEach",
      code: `${vi}beforeEach(() => {\n  vi.useFakeTimers();\n});\nit("waits", async () => {\n  const waiting = new Promise((resolve) => setTimeout(resolve, 1000));\n  await vi.advanceTimersByTimeAsync(1000);\n  await waiting;\n});`,
    },
    {
      name: "a wait under fake timers that fake setTimeout",
      code: `${vi}it("waits", async () => {\n  vi.useFakeTimers({ toFake: ["setTimeout"] });\n  await new Promise((resolve) => setTimeout(resolve, 50));\n});`,
    },
  ],
  invalid: [
    {
      name: "performance.now compared with a threshold",
      code: "const started = performance.now();\nrun();\nexpect(performance.now() - started).toBeLessThan(50);",
      errors,
    },
    {
      name: "an elapsed time held in a variable",
      code: "const started = Date.now();\nawait run();\nconst elapsed = Date.now() - started;\nexpect(elapsed).toBeGreaterThan(100);",
      errors,
    },
    {
      name: "an elapsed time in a condition",
      code: "if (performance.now() - t0 > 100) {\n  throw new Error('slow');\n}",
      errors,
    },
    {
      name: "an elapsed time a function returns",
      code: "const timed = async () => {\n  const at = Date.now();\n  await run();\n  return Date.now() - at;\n};\nexpect(await timed()).toBeLessThan(5);",
      errors,
    },
    {
      name: "an elapsed time under fake timers that leave Date real",
      code: `${vi}it("waits", () => {\n  vi.useFakeTimers({ toFake: ["setTimeout"] });\n  const started = Date.now();\n  run();\n  expect(Date.now() - started).toBeLessThan(5);\n});`,
      errors,
    },
    {
      name: "a timer promise",
      code: "await new Promise((resolve) => setTimeout(resolve, 50));",
      errors,
    },
    {
      name: "a timer promise with a block body",
      code: "await new Promise((resolve) => {\n  setTimeout(() => resolve('late'), 100);\n});",
      errors,
    },
    {
      name: "node:timers/promises",
      code: 'import { setTimeout as delay } from "node:timers/promises";\nawait delay(20);',
      errors,
    },
    {
      name: "node:timers/promises through a namespace",
      code: 'import * as timers from "node:timers/promises";\nawait timers.setTimeout(20);',
      errors,
    },
    {
      name: "each call to a local sleep helper",
      code: `${sleep}await sleep(5);\nawait sleep(0);\nawait sleep(10);`,
      errors: [...errors, ...errors],
    },
    {
      name: "a helper whose delay defaults to more than 0, called without one",
      code: "const wait = (ms = 50) => new Promise((resolve) => setTimeout(resolve, ms));\nawait wait();",
      errors,
    },
    {
      name: "a helper that calls a sleep helper",
      code: `${sleep}async function pause(ms) {\n  await sleep(ms);\n}\nawait pause(5);`,
      errors,
    },
    {
      name: "an exported sleep helper",
      code: "export const sleep = (ms) =>\n  new Promise((resolve) => {\n    setTimeout(resolve, ms);\n  });",
      errors,
    },
    {
      name: "a setTimeout outside a Promise",
      code: "setTimeout(() => controller.abort(), 50);",
      errors,
    },
    {
      name: "a setTimeout in a ReadableStream's pull",
      code: "new ReadableStream({\n  pull: (controller) => {\n    setTimeout(() => controller.close(), 20);\n  },\n});",
      errors,
    },
    {
      name: "a setInterval with a delay",
      code: "const sending = setInterval(() => socket.write(piece), 250);",
      errors,
    },
    {
      name: "a globalThis.setTimeout with a delay",
      code: "globalThis.setTimeout(() => controller.abort(), 50);",
      errors,
    },
    {
      name: "a globalThis.setInterval with a delay",
      code: "globalThis.setInterval(tick, 50);",
      errors,
    },
    {
      name: "a helper that passes its delay parameter to setInterval",
      code: "function every(run, ms) {\n  return setInterval(run, ms);\n}\nevery(tick, 100);",
      errors,
    },
    {
      name: "a setInterval under fake timers that fake only setTimeout",
      code: `${vi}it("ticks", () => {\n  vi.useFakeTimers({ toFake: ["setTimeout"] });\n  setInterval(tick, 250);\n});`,
      errors,
    },
    {
      name: "a wait under fake timers that fake only Date",
      code: `${vi}it("waits", async () => {\n  vi.useFakeTimers({ toFake: ["Date"] });\n  await new Promise((resolve) => setTimeout(resolve, 50));\n});`,
      errors,
    },
    {
      name: "a wait beside a test that uses fake timers",
      code: `${vi}describe("gate", () => {\n  it("fakes", () => {\n    vi.useFakeTimers();\n  });\n  it("waits", async () => {\n    await new Promise((resolve) => setTimeout(resolve, 50));\n  });\n});`,
      errors,
    },
  ],
});
