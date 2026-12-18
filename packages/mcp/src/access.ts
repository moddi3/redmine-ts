import { isAtLeastAsStrict } from "@redmine-ts/sdk";
import type { Access } from "@redmine-ts/sdk";

export function strictest(first: Access, ...more: ReadonlyArray<Access>): Access {
  return more.reduce((most, mode) => (isAtLeastAsStrict(mode, most) ? mode : most), first);
}
