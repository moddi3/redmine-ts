import type { Access } from "@redmine-ts/sdk";

export const LEAST_TO_MOST_STRICT: ReadonlyArray<Access> = ["full", "no-delete", "read-only"];

export function strictest(...modes: ReadonlyArray<Access>): Access {
  const at = Math.max(...modes.map((mode) => LEAST_TO_MOST_STRICT.indexOf(mode)));
  return LEAST_TO_MOST_STRICT[at] ?? "read-only";
}
