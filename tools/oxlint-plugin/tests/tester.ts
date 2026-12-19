import { RuleTester } from "vite-plus/lint/plugins-dev";
import { describe, it } from "vite-plus/test";

RuleTester.describe = describe;
RuleTester.it = it;

export const tester = new RuleTester({
  cwd: new URL("fixtures", import.meta.url).pathname,
  languageOptions: { sourceType: "module" },
});
