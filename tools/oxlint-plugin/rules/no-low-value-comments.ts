// Adapted from oxlint-plugin-t3code, https://github.com/pingdotgg/t3code
// Copyright (c) 2026 T3 Tools Inc. MIT License: see LICENSE-t3code in this folder.
import type { Comment } from "vite-plus/lint/plugins";
import { defineRule } from "vite-plus/lint/plugins";

import { publicApiFiles } from "../public-api.ts";

const TS_FILE_PATTERN = /\.[cm]?tsx?$/u;
const DIRECTIVE_PATTERN = /^\s*(?:(?:oxlint|eslint)-|@ts-|prettier-ignore|\/\s*<reference\s)/u;
const LINK_PATTERN = /https?:\/\//u;
const LICENSE_PATTERN = /^!|@license|\bcopyright\b|\bSPDX-License-Identifier\b/iu;
const DIVIDER_LINE_PATTERN = /^(?:[-=*#~_/+]{3,}.*|.*[-=*#~_]{3,})$/u;
const TEST_STEP_PATTERN = /^(?:arrange|act|assert|given|when|then)\s*[:.]?$/iu;
const TASK_MARKER_PATTERN = /\b(?:TODO|FIXME|XXX|HACK)\b/u;
// `owner/repo#123` names another tracker; a bare `#123` points nowhere outside this repository.
const BARE_ISSUE_REF_PATTERN = /(?<![\w/&#-])#[1-9]\d{0,5}(?![\w-])/u;
const CODE_SPAN_PATTERN = /`[^`]*`/gu;
const JSDOC_TYPE_PATTERN = /^@(?:param|returns?|type|typedef)\s+\{/u;
const EMPTY_JSDOC_TAG_PATTERN = /^@(?:param(?:\s+\[?[\w$.]+\]?)?|returns?)$/u;
const COMMENTED_CODE_PATTERN =
  /^(?:(?:(?:const|let|var)\s+[\w${}[\], ]+=.*|import\s.+\sfrom\s+["'].+["']|(?:await\s+|return\s+)?[\w$.]+\(.*\)|[\w$.[\]]+\s*=\s*.+);|(?:if|for|while|switch)\s*\(.*\)\s*\{|\}(?:\s*else\s*\{)?)$/u;
const DECLARATION_PATTERN =
  /^\s*(?:export\s+)?(?:default\s+)?(?:declare\s+)?(?:async\s+)?(?:static\s+)?(?:readonly\s+)?(?:(?:const|let|var|function\*?|class|interface|type|enum)\s+)?([A-Za-z_$][\w$]*)\s*[?!]?\s*[:=(<{]/u;
const FILLER_WORDS = new Set(
  "a an the of for to in on at by with from and or is are be this that it its as get set return create new current value given whether".split(
    " ",
  ),
);
const MAX_COMMENT_LINES = 4;

const stem = (word: string): string => (word.length > 3 ? word.replace(/([^s])s$/u, "$1") : word);
const words = (text: string): Array<string> =>
  (text.toLowerCase().match(/[a-z0-9]+/gu) ?? [])
    .filter((word) => !FILLER_WORDS.has(word))
    .map(stem)
    .filter((word) => !FILLER_WORDS.has(word));
const identifierWords = (name: string): Array<string> =>
  words(
    name.replaceAll(/([a-z0-9])([A-Z])/gu, "$1 $2").replaceAll(/([A-Z]+)([A-Z][a-z])/gu, "$1 $2"),
  );
const commentLines = (comment: Comment): Array<string> =>
  comment.value
    .split("\n")
    .map((line) => line.replace(/^\s*\*?\s?/u, "").trim())
    .filter((line) => line !== "");

const publicEntries = (options: unknown): Array<string> =>
  typeof options === "object" &&
  options !== null &&
  "publicApi" in options &&
  Array.isArray(options.publicApi)
    ? options.publicApi.map(String)
    : [];

interface Group {
  comments: Array<Comment>;
  lines: Array<string>;
}

export default defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Reject comments that repeat the code, divide sections, or run long." },
    messages: {
      lowValue:
        "Comment restates the code, labels a step, or runs past 4 lines. Delete it, or move the reason into a name, a type, or a test. Kept comments: license, a vendor or protocol constraint with a link, public API JSDoc.",
    },
    schema: [
      {
        type: "object",
        properties: { publicApi: { type: "array", items: { type: "string" } } },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const { sourceCode } = context;
    const isTypeScript = TS_FILE_PATTERN.test(context.filename);
    // AST only: every JSDoc block in a file the published entries re-export from counts as public API.
    const isPublicFile = publicApiFiles(context.cwd, publicEntries(context.options[0])).has(
      context.physicalFilename,
    );

    // Consecutive `//` lines at one indent read as one comment.
    const groups: Array<Group> = [];
    for (const comment of sourceCode.getAllComments()) {
      const group = groups.at(-1);
      const previous = group?.comments.at(-1);
      if (
        group &&
        comment.type === "Line" &&
        previous?.type === "Line" &&
        previous.loc.end.line === comment.loc.start.line - 1 &&
        previous.loc.start.column === comment.loc.start.column
      ) {
        group.comments.push(comment);
        group.lines.push(...commentLines(comment));
      } else {
        groups.push({ comments: [comment], lines: commentLines(comment) });
      }
    }

    const restatesNextName = (lastLine: number, lines: ReadonlyArray<string>): boolean => {
      if (lines.some((line) => line.startsWith("@"))) {
        return false;
      }
      const name = DECLARATION_PATTERN.exec(sourceCode.lines[lastLine] ?? "")?.[1];
      if (name === undefined) {
        return false;
      }
      const content = words(lines.join(" "));
      if (content.length === 0 || content.length > 6) {
        return false;
      }
      const nameWords = new Set(identifierWords(name));
      return content.every((word) => nameWords.has(word));
    };

    const isLowValue = ({ comments, lines }: Group): boolean => {
      const text = comments.map((comment) => comment.value).join("\n");
      const isLine = comments[0]?.type === "Line";
      const isPublicDoc = isPublicFile && !isLine && text.startsWith("*");
      if (lines.length === 0 || DIRECTIVE_PATTERN.test(text) || LINK_PATTERN.test(text)) {
        return false;
      }
      return (
        lines.some((line) => DIVIDER_LINE_PATTERN.test(line)) ||
        (isLine && lines.length === 1 && TEST_STEP_PATTERN.test(lines[0] ?? "")) ||
        TASK_MARKER_PATTERN.test(text) ||
        BARE_ISSUE_REF_PATTERN.test(text.replaceAll(CODE_SPAN_PATTERN, "")) ||
        (isTypeScript && lines.some((line) => JSDOC_TYPE_PATTERN.test(line))) ||
        lines.some((line) => EMPTY_JSDOC_TAG_PATTERN.test(line)) ||
        (isLine && lines.every((line) => COMMENTED_CODE_PATTERN.test(line))) ||
        (!isPublicDoc &&
          (restatesNextName(comments.at(-1)?.loc.end.line ?? 0, lines) ||
            (lines.length > MAX_COMMENT_LINES && !LICENSE_PATTERN.test(text))))
      );
    };

    return {
      Program() {
        for (const group of groups) {
          const first = group.comments[0];
          const last = group.comments.at(-1);
          if (!first || !last || !isLowValue(group)) {
            continue;
          }
          context.report({
            loc: { start: first.loc.start, end: last.loc.end },
            messageId: "lowValue",
          });
        }
      },
    };
  },
});
