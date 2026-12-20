import { definePlugin } from "vite-plus/lint/plugins";

import noLowValueComments from "./rules/no-low-value-comments.ts";
import noOwnModuleMocking from "./rules/no-own-module-mocking.ts";
import noScentComments from "./rules/no-scent-comments.ts";
import noTimeInTests from "./rules/no-time-in-tests.ts";
import noUnreasonedTestTimeout from "./rules/no-unreasoned-test-timeout.ts";
import requireSuppressionReason from "./rules/require-suppression-reason.ts";

export default definePlugin({
  meta: { name: "redmine" },
  rules: {
    "no-low-value-comments": noLowValueComments,
    "no-own-module-mocking": noOwnModuleMocking,
    "no-scent-comments": noScentComments,
    "no-time-in-tests": noTimeInTests,
    "no-unreasoned-test-timeout": noUnreasonedTestTimeout,
    "require-suppression-reason": requireSuppressionReason,
  },
});
