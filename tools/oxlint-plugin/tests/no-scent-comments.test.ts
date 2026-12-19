import rule, { MESSAGE } from "../rules/no-scent-comments.ts";
import { tester } from "./tester.ts";

const errors = [{ message: MESSAGE }];
const scents = [
  "IMPORTANT: keep the order",
  "Do not remove this check",
  "Don't change the timeout",
  "don’t change the timeout",
  "Skip retries for now",
  "A temporary cache",
  "Workaround for the parser",
  "A hack around the cache",
  "Too risky to touch",
  "It is fine for now",
];

tester.run("no-scent-comments", rule, {
  valid: [
    { name: "a comment that says why", code: "// Redmine answers 422 to a stale token.\nf();" },
    {
      name: "a scent word with a link to the source",
      code: "// Workaround for https://github.com/redmine/redmine/pull/1\nf();",
    },
    {
      name: "a word that only contains a scent word",
      code: "// Importantly, hackers retry.\nf();",
    },
    { name: "a scent word in a string", code: "const label = 'temporary';" },
  ],
  invalid: scents.map((text) => ({ name: text, code: `// ${text}\nf();`, errors })),
});
