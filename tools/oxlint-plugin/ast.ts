// Adapted from oxlint-plugin-t3code, https://github.com/pingdotgg/t3code
// Copyright (c) 2026 T3 Tools Inc. MIT License: see LICENSE-t3code in this folder.
import type { ESTree, Scope, SourceCode, Variable } from "vite-plus/lint/plugins";

type Node = ESTree.Node;

export const FUNCTIONS = new Set([
  "ArrowFunctionExpression",
  "FunctionDeclaration",
  "FunctionExpression",
]);

const TEST_FUNCTIONS = new Set(["describe", "it", "suite", "test"]);
const TEST_MODULES = new Set(["vite-plus/test", "vitest"]);

export function unwrap(node: Node | null | undefined): Node | undefined {
  let current = node ?? undefined;
  for (;;) {
    switch (current?.type) {
      case "ChainExpression":
      case "ParenthesizedExpression":
      case "TSAsExpression":
      case "TSNonNullExpression":
      case "TSSatisfiesExpression":
      case "TSTypeAssertion":
        current = current.expression;
        break;
      default:
        return current;
    }
  }
}

export function propertyName(node: Node | null | undefined): string | undefined {
  if (node?.type === "Identifier") {
    return node.name;
  }
  if (node?.type === "Literal" && typeof node.value === "string") {
    return node.value;
  }
  return undefined;
}

/** The member name of `object.name` or `object["name"]`; a dynamic key has none. */
export function memberName(node: Node | undefined): string | undefined {
  if (node?.type !== "MemberExpression") {
    return undefined;
  }
  return node.computed ? propertyName(unwrap(node.property)) : propertyName(node.property);
}

/** Walks `it.each(cases)` or `describe.skipIf(x)` down to the name that registers the test. */
function chainRoot(node: Node | undefined): string | undefined {
  const value = unwrap(node);
  if (value?.type === "Identifier") {
    return value.name;
  }
  if (value?.type === "MemberExpression") {
    return chainRoot(value.object);
  }
  if (value?.type === "CallExpression") {
    return chainRoot(value.callee);
  }
  return undefined;
}

export function isTestChain(node: Node | undefined): boolean {
  return TEST_FUNCTIONS.has(chainRoot(node) ?? "");
}

export function resolve(sourceCode: SourceCode, identifier: Node): Variable | undefined {
  if (identifier.type !== "Identifier") {
    return undefined;
  }
  for (
    let scope: Scope | null = sourceCode.getScope(identifier);
    scope !== null;
    scope = scope.upper
  ) {
    const variable = scope.set.get(identifier.name);
    if (variable) {
      return variable;
    }
  }
  return undefined;
}

export function importSource(variable: Variable | undefined): string | undefined {
  const definition = variable?.defs[0];
  if (definition?.type !== "ImportBinding" || definition.parent?.type !== "ImportDeclaration") {
    return undefined;
  }
  return definition.parent.source.value;
}

/** The name a binding was imported under, `vi` for `import { vi as t } from "vite-plus/test"`. */
export function importedName(variable: Variable | undefined): string | undefined {
  const node = variable?.defs[0]?.node;
  return node?.type === "ImportSpecifier" ? propertyName(node.imported) : undefined;
}

export function isVi(sourceCode: SourceCode, node: Node | undefined): boolean {
  if (node?.type !== "Identifier") {
    return false;
  }
  const variable = resolve(sourceCode, node);
  if (!variable || variable.defs.length === 0) {
    return node.name === "vi";
  }
  return TEST_MODULES.has(importSource(variable) ?? "") && importedName(variable) === "vi";
}

export function enclosingFunction(node: Node): Node | undefined {
  for (let current = node.parent; current; current = current.parent) {
    if (FUNCTIONS.has(current.type)) {
      return current;
    }
  }
  return undefined;
}

export function contains(outer: Node, inner: Node): boolean {
  return outer.range[0] <= inner.range[0] && inner.range[1] <= outer.range[1];
}
