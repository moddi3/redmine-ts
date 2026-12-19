import { defineRule } from "vite-plus/lint/plugins";

import { groupAdjacentLineComments } from "../comments.ts";

const SCENT_PATTERN =
  /\b(?:important|do not remove|don['’]t change|for now|temporar(?:y|ily)|workarounds?|hack(?:s|y|ed|ing)?|too risky)\b/iu;
const LINK_PATTERN = /https?:\/\//u;

export default defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Reject comments that guard a constraint with warning words." },
    messages: {
      scent:
        "This comment guards a constraint in prose. Encode it: a type, a test, or a lint rule. If it is a vendor or protocol constraint, link the source.",
    },
  },
  create(context) {
    return {
      Program() {
        for (const { comments } of groupAdjacentLineComments(context.sourceCode.getAllComments())) {
          const text = comments.map((comment) => comment.value).join("\n");
          const first = comments[0];
          const last = comments.at(-1);
          if (!first || !last || !SCENT_PATTERN.test(text) || LINK_PATTERN.test(text)) {
            continue;
          }
          context.report({
            loc: { start: first.loc.start, end: last.loc.end },
            messageId: "scent",
          });
        }
      },
    };
  },
});
