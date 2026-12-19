import { resolve } from "node:path";
import { RuleTester } from "vite-plus/lint/plugins-dev";
import { describe, it } from "vite-plus/test";

RuleTester.describe = describe;
RuleTester.it = it;

export const tester = new RuleTester({
  cwd: resolve(import.meta.dirname, "fixtures"),
  languageOptions: { sourceType: "module" },
});
