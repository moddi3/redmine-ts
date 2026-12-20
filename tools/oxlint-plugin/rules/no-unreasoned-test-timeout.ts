// Adapted from oxlint-plugin-t3code, https://github.com/pingdotgg/t3code
// Copyright (c) 2026 T3 Tools Inc. MIT License: see LICENSE-t3code in this folder.
import type { ESTree } from "vite-plus/lint/plugins";
import { defineRule } from "vite-plus/lint/plugins";

import {
  FUNCTIONS,
  importSource,
  isTestChain,
  memberName,
  propertyName,
  resolve,
  unwrap,
} from "../ast.ts";

const SKIPS = new Set(["skip", "skipIf", "todo"]);

function statementOf(node: ESTree.Node): ESTree.Node {
  let current = node;
  while (current.parent && !/(?:Statement|Declaration)$/u.test(current.type)) {
    current = current.parent;
  }
  return current;
}

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Forbid a per-test timeout, and a skipped test, unless a comment says why.",
    },
    messages: {
      timeout:
        "A per-test timeout hides a slow or hanging test. Make it fast (smaller input, fake timers, a property with fewer runs) or say on the line above why it needs this long.",
      skip: "A skipped test needs a reason. Say on the line above why it is skipped and when it runs.",
    },
  },
  create(context) {
    const { sourceCode } = context;

    const comments = sourceCode.getAllComments();
    const startsLine = (node: ESTree.Node | ESTree.Comment): boolean =>
      (sourceCode.lines[node.loc.start.line - 1] ?? "").slice(0, node.loc.start.column).trim() ===
      "";

    // A reason sits on the line above a node that starts its line, or on the node's own line.
    const reasonedAt = (node: ESTree.Node): boolean =>
      comments.some(
        (comment) =>
          comment.loc.end.line === node.loc.start.line ||
          comment.loc.start.line === node.loc.start.line ||
          (startsLine(node) &&
            startsLine(comment) &&
            comment.loc.end.line === node.loc.start.line - 1),
      );

    // A timeout imported from a shared helper scales with something the helper names, such as
    // the property runs.
    const isImported = (node: ESTree.Node | undefined): boolean => {
      const value = unwrap(node);
      if (value?.type === "Identifier") {
        return importSource(resolve(sourceCode, value)) !== undefined;
      }
      return false;
    };

    const timeoutIn = (node: ESTree.Node | undefined): ESTree.Node | undefined => {
      const value = unwrap(node);
      if (!value || FUNCTIONS.has(value.type) || isImported(value)) {
        return undefined;
      }
      if (value.type !== "ObjectExpression") {
        return value;
      }
      const property = value.properties.find(
        (entry): entry is ESTree.ObjectProperty =>
          entry.type === "Property" && propertyName(entry.key) === "timeout",
      );
      return property && !isImported(property.value) ? property : undefined;
    };

    return {
      CallExpression(node) {
        const { arguments: args } = node;
        if (args.length < 3 || !isTestChain(node.callee)) {
          return;
        }
        const options = unwrap(args[1]);
        const timeout =
          timeoutIn(args.at(-1)) ??
          (options?.type === "ObjectExpression" ? timeoutIn(options) : undefined);
        if (timeout && !reasonedAt(timeout) && !reasonedAt(statementOf(node))) {
          context.report({ node: timeout, messageId: "timeout" });
        }
      },
      MemberExpression(node) {
        if (!SKIPS.has(memberName(node) ?? "") || !isTestChain(node.object)) {
          return;
        }
        if (!reasonedAt(node) && !reasonedAt(statementOf(node))) {
          context.report({ node: node.property, messageId: "skip" });
        }
      },
    };
  },
});
