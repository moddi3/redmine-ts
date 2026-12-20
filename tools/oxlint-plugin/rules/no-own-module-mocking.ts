// Adapted from anti-slop, https://github.com/dmmulroy/anti-slop
// Copyright (c) 2026 Dillon Mulroy. MIT License: see LICENSE-anti-slop in this folder.
import type { ESTree } from "vite-plus/lint/plugins";
import { defineRule } from "vite-plus/lint/plugins";

import { importSource, importedName, memberName, resolve, unwrap } from "../ast.ts";

const MOCK_METHODS = new Set(["doMock", "mock"]);
const TEST_MODULES = new Set(["vite-plus/test", "vitest"]);
const OWN_SPECIFIER = /^(?:\.|\/|#|@redmine-ts\/)/u;

function specifier(node: ESTree.Node | undefined): string | undefined {
  const value = unwrap(node);
  if (value?.type === "Literal" && typeof value.value === "string") {
    return value.value;
  }
  if (value?.type === "TemplateLiteral" && value.expressions.length === 0) {
    return value.quasis[0]?.value.cooked ?? undefined;
  }
  if (value?.type === "ImportExpression") {
    return specifier(value.source);
  }
  return undefined;
}

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Forbid vi.mock and vi.doMock of a module of this repository." },
    messages: {
      ownModule:
        "Mocking our own module tests the mock. Pass a fake fetch, clock, or dependency through the public API (see testEngine in the SDK tests).",
    },
  },
  create(context) {
    const isVi = (node: ESTree.Node | undefined): boolean => {
      if (node?.type !== "Identifier") {
        return false;
      }
      const variable = resolve(context.sourceCode, node);
      if (!variable || variable.defs.length === 0) {
        return node.name === "vi";
      }
      return TEST_MODULES.has(importSource(variable) ?? "") && importedName(variable) === "vi";
    };

    return {
      CallExpression(node) {
        const callee = unwrap(node.callee);
        if (
          callee?.type !== "MemberExpression" ||
          !MOCK_METHODS.has(memberName(callee) ?? "") ||
          !isVi(unwrap(callee.object))
        ) {
          return;
        }
        const module = specifier(node.arguments[0]);
        if (module === undefined || OWN_SPECIFIER.test(module)) {
          context.report({ node, messageId: "ownModule" });
        }
      },
    };
  },
});
