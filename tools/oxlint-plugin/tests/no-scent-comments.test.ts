import rule from "../rules/no-scent-comments.ts";
import { tester } from "./tester.ts";

const errors = [{ messageId: "scent" }];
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
  "Two workarounds for the parser",
  "Hacks around the cache",
  "A hacky retry",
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
    {
      name: "a scent word whose link sits on the next // line",
      code: "// Workaround for the Redmine bug described at\n// https://www.redmine.org/issues/123\nf();",
    },
    { name: "a scent word in a string", code: "const label = 'temporary';" },
  ],
  invalid: [
    ...scents.map((text) => ({ name: text, code: `// ${text}\nf();`, errors })),
    {
      name: "a scent word over // lines that hold no link",
      code: "// A workaround for the parser,\n// which drops the last line.\nf();",
      errors,
    },
    {
      name: "a link in a // line that does not touch the scent line",
      code: "// A workaround for the parser.\n\n// https://www.redmine.org/issues/123\nf();",
      errors,
    },
  ],
});
