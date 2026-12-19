import { definePlugin } from "vite-plus/lint/plugins";

import noLowValueComments from "./rules/no-low-value-comments.ts";
import noScentComments from "./rules/no-scent-comments.ts";
import requireSuppressionReason from "./rules/require-suppression-reason.ts";

export default definePlugin({
  meta: { name: "redmine" },
  rules: {
    "no-low-value-comments": noLowValueComments,
    "no-scent-comments": noScentComments,
    "require-suppression-reason": requireSuppressionReason,
  },
});
