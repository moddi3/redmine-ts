// Adapted from oxlint-plugin-t3code, https://github.com/pingdotgg/t3code
// Copyright (c) 2026 T3 Tools Inc. MIT License: see LICENSE-t3code in this folder.
import type { Comment } from "vite-plus/lint/plugins";
import { defineRule } from "vite-plus/lint/plugins";

const DIRECTIVE_PATTERN =
  /^\s*\*?\s*(?:(?:oxlint|eslint)-(?:disable|enable)|@ts-(?:expect-error|ignore))/u;
const TS_DIRECTIVE_PATTERN = /^\s*\*?\s*@ts-(?:expect-error|ignore)(?![\w-])(.*)$/su;
const EMPTY_COMMENT_PATTERN = /^[\s*]*$/u;

export default defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Require every lint or type-checker suppression to say why." },
    messages: {
      missingReason:
        'Suppression without a reason. Fix the code, or add " -- <why the rule is wrong here>". For no-unsafe-type-assertion, narrow with a guard or a schema instead.',
    },
  },
  create(context) {
    const { sourceCode } = context;
    return {
      Program() {
        const comments = sourceCode.getAllComments();
        const ownLineCommentsByEndLine = new Map<number, Comment>();
        for (const comment of comments) {
          const { line, column } = comment.loc.start;
          if ((sourceCode.lines[line - 1] ?? "").slice(0, column).trim() === "") {
            ownLineCommentsByEndLine.set(comment.loc.end.line, comment);
          }
        }

        // Stacked directives share the explanation above the first of them.
        const explainedAbove = (directive: Comment): boolean => {
          let above = ownLineCommentsByEndLine.get(directive.loc.start.line - 1);
          while (
            above &&
            (DIRECTIVE_PATTERN.test(above.value) || EMPTY_COMMENT_PATTERN.test(above.value))
          ) {
            above = ownLineCommentsByEndLine.get(above.loc.start.line - 1);
          }
          return above !== undefined;
        };

        for (const directive of sourceCode.getDisableDirectives().directives) {
          if (
            directive.type === "enable" ||
            directive.justification.trim() ||
            explainedAbove(directive.node)
          ) {
            continue;
          }
          context.report({ loc: directive.node.loc, messageId: "missingReason" });
        }

        // TypeScript reads the text after its directive as the description.
        for (const comment of comments) {
          const after = TS_DIRECTIVE_PATTERN.exec(comment.value)?.[1];
          if (
            after === undefined ||
            after.replace(/^[\s:-]+/u, "").trim() ||
            explainedAbove(comment)
          ) {
            continue;
          }
          context.report({ loc: comment.loc, messageId: "missingReason" });
        }
      },
    };
  },
});
