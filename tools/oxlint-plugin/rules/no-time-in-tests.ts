// Adapted from oxlint-plugin-t3code, https://github.com/pingdotgg/t3code
// Copyright (c) 2026 T3 Tools Inc. MIT License: see LICENSE-t3code in this folder.
import type { ESTree, Variable } from "vite-plus/lint/plugins";
import { defineRule } from "vite-plus/lint/plugins";

import {
  FUNCTIONS,
  contains,
  enclosingFunction,
  importSource,
  importedName,
  memberName,
  propertyName,
  resolve,
  unwrap,
} from "../ast.ts";

type Node = ESTree.Node;
type Faked = "clock" | "wait";

const CLOCKS = new Set(["Date.now", "performance.now"]);
const RELATIONS = new Set(["<", "<=", ">", ">="]);
const TIMER_PROMISES = new Set(["node:timers/promises", "timers/promises"]);
const HOOKS = new Set(["afterAll", "afterEach", "beforeAll", "beforeEach"]);

function isClockCall(node: Node | undefined): boolean {
  const value = unwrap(node);
  if (value?.type !== "CallExpression") {
    return false;
  }
  const callee = unwrap(value.callee);
  const object = callee?.type === "MemberExpression" ? unwrap(callee.object) : undefined;
  return object?.type === "Identifier" && CLOCKS.has(`${object.name}.${memberName(callee) ?? ""}`);
}

function isZero(node: Node | undefined): boolean {
  const value = unwrap(node);
  return value === undefined || (value.type === "Literal" && value.value === 0);
}

/** What a `vi.useFakeTimers(...)` call fakes, from its `toFake` list when the list is literal. */
function faked(call: ESTree.CallExpression): ReadonlySet<Faked> {
  const options = unwrap(call.arguments[0]);
  const list =
    options?.type === "ObjectExpression"
      ? options.properties.find(
          (entry): entry is ESTree.ObjectProperty =>
            entry.type === "Property" && propertyName(entry.key) === "toFake",
        )
      : undefined;
  const value = unwrap(list?.value);
  if (value?.type !== "ArrayExpression") {
    return new Set(["clock", "wait"]);
  }
  const names = new Set(
    value.elements.map((element) => propertyName(unwrap(element ?? undefined))),
  );
  const kinds = new Set<Faked>();
  if (names.has("Date") || names.has("performance")) {
    kinds.add("clock");
  }
  if (names.has("setTimeout")) {
    kinds.add("wait");
  }
  return kinds;
}

/** The call that takes `node` as an argument. */
function callTaking(node: Node): ESTree.CallExpression | undefined {
  const parent = node.parent;
  return parent?.type === "CallExpression" && parent.arguments.some((argument) => argument === node)
    ? parent
    : undefined;
}

/**
 * The code a fake-timer call governs: the test or describe body it sits in, or, from a hook,
 * the describe body or file around the hook.
 */
function governed(call: ESTree.CallExpression, program: Node): Node {
  const fn = enclosingFunction(call);
  if (!fn) {
    return program;
  }
  const registration = callTaking(fn);
  const callee = unwrap(registration?.callee);
  if (registration && callee?.type === "Identifier" && HOOKS.has(callee.name)) {
    return enclosingFunction(registration) ?? program;
  }
  return fn;
}

/** The parameter that holds `variable`, and its default, which a call without the argument gets. */
function parameterOf(
  fn: Node,
  variable: Variable | undefined,
): { index: number; fallback: Node | null } | undefined {
  if (!variable || !FUNCTIONS.has(fn.type) || !("params" in fn)) {
    return undefined;
  }
  for (const [index, param] of fn.params.entries()) {
    const name = param.type === "AssignmentPattern" ? param.left : param;
    if (name.type === "Identifier" && variable.identifiers.includes(name)) {
      return { index, fallback: param.type === "AssignmentPattern" ? param.right : null };
    }
  }
  return undefined;
}

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Forbid real time in unit tests: elapsed wall-clock thresholds and waits on a real timer.",
    },
    messages: {
      realTime:
        "Real time in a unit test flakes under load. Use vi.useFakeTimers() and advance the clock, or assert on an event or a count of operations instead of elapsed time.",
    },
  },
  create(context) {
    const { sourceCode } = context;
    const fakeTimerCalls: Array<ESTree.CallExpression> = [];
    const calls: Array<ESTree.CallExpression> = [];
    const subtractions: Array<ESTree.BinaryExpression> = [];
    const writes: Array<{ target: Node; value: Node }> = [];
    const returns: Array<{ fn: Node; value: Node }> = [];
    const comparisons: Array<Node> = [];

    const isFakeTimersCall = (node: ESTree.CallExpression): boolean => {
      const callee = unwrap(node.callee);
      if (callee?.type !== "MemberExpression" || memberName(callee) !== "useFakeTimers") {
        return false;
      }
      const object = unwrap(callee.object);
      if (object?.type !== "Identifier") {
        return false;
      }
      const variable = resolve(sourceCode, object);
      return !variable || variable.defs.length === 0
        ? object.name === "vi"
        : importedName(variable) === "vi";
    };

    const timerPromiseDelay = (node: ESTree.CallExpression): Node | null | undefined => {
      const callee = unwrap(node.callee);
      if (callee?.type === "Identifier") {
        const variable = resolve(sourceCode, callee);
        return TIMER_PROMISES.has(importSource(variable) ?? "") &&
          importedName(variable) === "setTimeout"
          ? (node.arguments[0] ?? null)
          : undefined;
      }
      if (callee?.type === "MemberExpression" && memberName(callee) === "setTimeout") {
        const object = unwrap(callee.object);
        const variable = object ? resolve(sourceCode, object) : undefined;
        return variable?.defs[0]?.node.type === "ImportNamespaceSpecifier" &&
          TIMER_PROMISES.has(importSource(variable) ?? "")
          ? (node.arguments[0] ?? null)
          : undefined;
      }
      return undefined;
    };

    const isPromiseExecutor = (fn: Node | undefined): boolean => {
      const parent = fn?.parent;
      if (parent?.type !== "NewExpression" || parent.arguments[0] !== fn) {
        return false;
      }
      const callee = unwrap(parent.callee);
      return callee?.type === "Identifier" && callee.name === "Promise";
    };

    // `new Promise((resolve) => setTimeout(resolve, n))`: a timer whose callback settles the wait.
    const callbackTimerDelay = (node: ESTree.CallExpression): Node | null | undefined => {
      const callee = unwrap(node.callee);
      if (callee?.type !== "Identifier" || callee.name !== "setTimeout") {
        return undefined;
      }
      const variable = resolve(sourceCode, callee);
      if (variable && variable.defs.length > 0) {
        return undefined;
      }
      return isPromiseExecutor(enclosingFunction(node)) ? (node.arguments[1] ?? null) : undefined;
    };

    return {
      CallExpression(node) {
        calls.push(node);
        if (isFakeTimersCall(node)) {
          fakeTimerCalls.push(node);
        }
        const callee = unwrap(node.callee);
        if (callee?.type === "Identifier" && callee.name === "expect" && node.arguments[0]) {
          comparisons.push(node.arguments[0]);
        }
      },
      BinaryExpression(node) {
        if (node.operator === "-") {
          subtractions.push(node);
        } else if (RELATIONS.has(node.operator)) {
          comparisons.push(node.left, node.right);
        }
      },
      VariableDeclarator(node) {
        if (node.init && node.id.type === "Identifier") {
          writes.push({ target: node.id, value: node.init });
        }
      },
      AssignmentExpression(node) {
        if (node.operator === "=" && node.left.type === "Identifier") {
          writes.push({ target: node.left, value: node.right });
        }
      },
      ReturnStatement(node) {
        const fn = enclosingFunction(node);
        if (fn && node.argument) {
          returns.push({ fn, value: node.argument });
        }
      },
      ArrowFunctionExpression(node) {
        if (node.expression && node.body.type !== "BlockStatement") {
          returns.push({ fn: node, value: node.body });
        }
      },
      "Program:exit"(program: ESTree.Program) {
        const regions = fakeTimerCalls.map((call) => ({
          region: governed(call, program),
          kinds: faked(call),
        }));
        const fake = (node: Node, kind: Faked): boolean =>
          regions.some(({ region, kinds }) => kinds.has(kind) && contains(region, node));

        const variableOf = (node: Node): Variable | undefined =>
          node.type === "Identifier" ? resolve(sourceCode, node) : undefined;
        const bindingOf = (fn: Node): Variable | undefined => {
          if (fn.type === "FunctionDeclaration" && fn.id) {
            return sourceCode.getDeclaredVariables(fn)[0];
          }
          const parent = fn.parent;
          return parent?.type === "VariableDeclarator" && parent.init === fn
            ? variableOf(parent.id)
            : undefined;
        };

        const clocks = new Set<Variable>();
        for (const { target, value } of writes) {
          const variable = variableOf(target);
          if (variable && isClockCall(value)) {
            clocks.add(variable);
          }
        }
        const isClock = (node: Node): boolean => {
          const value = unwrap(node);
          if (isClockCall(value)) {
            return true;
          }
          const variable = value ? variableOf(value) : undefined;
          return variable !== undefined && clocks.has(variable);
        };

        const elapsed = new Set<Node>(
          subtractions.filter((node) => isClock(node.left) || isClock(node.right)),
        );
        const elapsedVariables = new Set<Variable>();
        const elapsedFunctions = new Set<Variable>();
        const isElapsed = (node: Node | undefined): boolean => {
          let value = unwrap(node);
          if (value?.type === "AwaitExpression") {
            value = unwrap(value.argument);
          }
          if (!value) {
            return false;
          }
          if (elapsed.has(value)) {
            return true;
          }
          if (value.type === "Identifier") {
            const variable = variableOf(value);
            return variable !== undefined && elapsedVariables.has(variable);
          }
          if (value.type === "CallExpression") {
            const callee = unwrap(value.callee);
            const variable = callee ? variableOf(callee) : undefined;
            return variable !== undefined && elapsedFunctions.has(variable);
          }
          return false;
        };
        for (let grew = true; grew;) {
          grew = false;
          for (const { target, value } of writes) {
            const variable = variableOf(target);
            if (variable && !elapsedVariables.has(variable) && isElapsed(value)) {
              elapsedVariables.add(variable);
              grew = true;
            }
          }
          for (const { fn, value } of returns) {
            const variable = bindingOf(fn);
            if (variable && !elapsedFunctions.has(variable) && isElapsed(value)) {
              elapsedFunctions.add(variable);
              grew = true;
            }
          }
        }
        for (const node of comparisons) {
          if (isElapsed(node) && !fake(node, "clock")) {
            context.report({ node, messageId: "realTime" });
          }
        }

        // A helper whose delay is one of its parameters waits as long as its callers ask.
        const helpers = new Set<Variable>();
        const waits: Array<{ node: ESTree.CallExpression; delay: Node | null }> = [];
        for (const node of calls) {
          const delay = timerPromiseDelay(node) ?? callbackTimerDelay(node);
          if (delay !== undefined) {
            waits.push({ node, delay });
          }
        }
        const isExported = (variable: Variable): boolean =>
          variable.defs.some((definition) => {
            for (let node: Node | null = definition.node; node; node = node.parent) {
              if (
                node.type === "ExportNamedDeclaration" ||
                node.type === "ExportDefaultDeclaration"
              ) {
                return true;
              }
            }
            return false;
          }) ||
          variable.references.some(
            (reference) => reference.identifier.parent?.type === "ExportSpecifier",
          );

        const reported = new Set<Node>();
        const report = (node: Node): void => {
          if (!reported.has(node)) {
            reported.add(node);
            context.report({ node, messageId: "realTime" });
          }
        };
        const check = (node: ESTree.CallExpression, delay: Node | null): void => {
          if (isZero(delay ?? undefined) || fake(node, "wait")) {
            return;
          }
          const value = unwrap(delay ?? undefined);
          const variable = value ? variableOf(value) : undefined;
          for (let fn = enclosingFunction(node); fn; fn = enclosingFunction(fn)) {
            const parameter = parameterOf(fn, variable);
            if (parameter === undefined) {
              continue;
            }
            const helper = isPromiseExecutor(fn) ? undefined : bindingOf(fn);
            if (helper && !isExported(helper)) {
              if (!helpers.has(helper)) {
                helpers.add(helper);
                for (const reference of helper.references) {
                  const call = reference.identifier.parent;
                  if (call?.type === "CallExpression" && call.callee === reference.identifier) {
                    check(call, call.arguments[parameter.index] ?? parameter.fallback);
                  }
                }
              }
              return;
            }
            break;
          }
          report(node);
        };
        for (const { node, delay } of waits) {
          check(node, delay);
        }
      },
    };
  },
});
