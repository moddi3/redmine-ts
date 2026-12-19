// Adapted from oxlint-plugin-t3code, https://github.com/pingdotgg/t3code
// Copyright (c) 2026 T3 Tools Inc. MIT License: see LICENSE-t3code in this folder.
import type { Comment } from "vite-plus/lint/plugins";

export interface Group {
  comments: Array<Comment>;
  lines: Array<string>;
}

export const commentLines = (comment: Comment): Array<string> =>
  comment.value
    .split("\n")
    .map((line) => line.replace(/^\s*\*?\s?/u, "").trim())
    .filter((line) => line !== "");

export function groupAdjacentLineComments(comments: ReadonlyArray<Comment>): Array<Group> {
  const groups: Array<Group> = [];
  for (const comment of comments) {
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
  return groups;
}
