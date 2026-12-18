import { z } from "zod";
import { BY_METHOD } from "../catalog-tools.ts";
import { cutTail, cutText, TextRange, wholeText } from "../text-range.ts";
import { readPinned, WHOLE_TEXT_TEMPLATES } from "../text-resources.ts";
import type { ToolSpec } from "../tools.ts";
import { defineTool } from "./define.ts";
import { ToolError } from "../workflows/errors.ts";
import { invalidInput } from "../workflows/invalid-input.ts";

const TEMPLATES = WHOLE_TEXT_TEMPLATES.map((template) => template.uriTemplate).join(", ");

export const textReadTool: ToolSpec = defineTool({
  name: "text_read",
  title: "Read a long text",
  description: [
    "Reads a long text in ranges that fit the result budget: a wiki page, a description, a journal's notes, one journal as Markdown, or a text attachment.",
    "Pass the uri of a <field>_range from issues_get, issue_context, attachments_download or a wiki page tool, or one of these templates:",
    `${TEMPLATES}.`,
    "Returns {uri, text, range: {offset, next_offset, total_length, remaining, uri, hash}}. Call again with offset = range.next_offset and the same hash until remaining is 0.",
    "from_end: true returns the last part instead, where a log shows its error.",
    "If the client saves large results to a file, reading uri as a resource returns the whole text at once; otherwise page with text_read.",
  ].join(" "),
  input: z.strictObject({
    uri: z.string().min(1).describe("<field>_range.uri, such as redmine://issues/7/description."),
    offset: z
      .int()
      .min(0)
      .optional()
      .describe("range.next_offset of the last result; 0 for the start."),
    from_end: z
      .boolean()
      .optional()
      .describe("true for the last part that fits, starting at a line start. Takes no offset."),
    hash: z
      .string()
      .optional()
      .describe(
        "range.hash of the last result. Refused when the text changed since, so the parts join into one text.",
      ),
  }),
  output: z.object({
    uri: z.string(),
    text: z.string().describe("The part of the text from offset."),
    range: TextRange,
  }),
  ...BY_METHOD.GET,
  budgeted: true,
  run: async (rm, { uri, offset, from_end, hash }, { lookups, redact, unhidden, budget }) => {
    if (from_end && offset !== undefined) {
      throw invalidInput("from_end takes no offset. Pass one or the other.");
    }
    const read = await readPinned(rm, { lookups, redact, unhidden }, uri);
    if (read === undefined) {
      throw invalidInput(`uri ${uri} names no text that text_read reads. It reads ${TEMPLATES}`);
    }
    const whole = await wholeText(read.text, read.uri);
    if (hash !== undefined && hash !== whole.hash) {
      throw new ToolError(
        `The text at ${uri} changed since the read with hash ${hash}. Read it again from offset 0 without hash.`,
        { kind: "text_changed", uri, hash: whole.hash },
      );
    }
    const build = (text: string, range: TextRange) => ({ uri, text, range });
    return {
      structured: from_end
        ? cutTail(whole, budget, build)
        : cutText(whole, offset ?? 0, budget, "offset", true, build),
    };
  },
});
