import { defineRule } from "vite-plus/lint/plugins";

const SCENT_PATTERN =
  /\b(?:important|do not remove|don['’]t change|for now|temporary|workaround|hack|too risky)\b/iu;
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
        for (const comment of context.sourceCode.getAllComments()) {
          if (!SCENT_PATTERN.test(comment.value) || LINK_PATTERN.test(comment.value)) {
            continue;
          }
          context.report({ loc: comment.loc, messageId: "scent" });
        }
      },
    };
  },
});
