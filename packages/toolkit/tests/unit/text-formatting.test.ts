import { describe, expect, test } from "vite-plus/test";
import { createRedmineTools } from "../../src/index.ts";
import type { RedmineToolsOptions } from "../../src/index.ts";

const refuse: typeof fetch = () => {
  throw new Error("the tools sent a request");
};

function build(options: RedmineToolsOptions = {}) {
  const redmine = createRedmineTools(
    { baseUrl: "http://redmine.test", auth: { apiKey: "test-key" }, fetch: refuse },
    options,
  );
  const upload = redmine.tools.find((tool) => tool.name === "attachments_upload");
  return { instructions: redmine.instructions, upload: upload?.description ?? "" };
}

const COPY_ADVICE = "Copy the syntax that the issue's notes or description use";
const ESCAPES = "In a filename, write a space as %20, ( as %28 and ) as %29.";

describe("textFormatting", () => {
  test.each([
    {
      textFormatting: "common_mark",
      image: "To show an image in notes, write ![](shot.png).",
      absent: "!shot.png!",
      escapes: true,
      instruction:
        "This Redmine renders text as CommonMark (GitHub Flavored Markdown): write descriptions, notes and wiki pages in it.",
    },
    {
      textFormatting: "textile",
      image: "To show an image in notes, write !shot.png!.",
      absent: "![](shot.png)",
      escapes: true,
      instruction:
        "This Redmine renders text as Textile, not Markdown: write descriptions, notes and wiki pages in Textile.",
    },
    {
      textFormatting: "none",
      image: "Redmine shows notes as plain text, so no syntax shows an image in them.",
      absent: "shot.png",
      escapes: false,
      instruction:
        "This Redmine shows text as written, without formatting: write descriptions, notes and wiki pages as plain text.",
    },
  ] as const)(
    "$textFormatting names only its syntax in attachments_upload and the instructions",
    ({ textFormatting, image, absent, escapes, instruction }) => {
      const { instructions, upload } = build({ textFormatting });
      expect(upload).toContain(image);
      expect(upload).not.toContain(absent);
      expect(upload).not.toContain(COPY_ADVICE);
      expect(upload.includes(ESCAPES)).toBe(escapes);
      expect(instructions.split("\n")).toContain(instruction);
    },
  );

  test("unset, attachments_upload offers both syntaxes and the instructions name none", () => {
    const { instructions, upload } = build();
    expect(upload).toContain(
      "write ![](shot.png) where Redmine renders CommonMark or !shot.png! where it renders Textile.",
    );
    expect(upload).toContain(COPY_ADVICE);
    expect(instructions).not.toMatch(/CommonMark|Textile|plain text/);
  });

  test.each(["markdown", "", "CommonMark"])("throws a TypeError for %j", (value) => {
    // @ts-expect-error a value from outside TypeScript
    expect(() => build({ textFormatting: value })).toThrow(
      new TypeError("textFormatting must be one of common_mark, textile, none"),
    );
  });
});
