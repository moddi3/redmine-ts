import { RedmineError } from "../../src/index.ts";
import type { RedmineErrorData } from "../../src/index.ts";

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
const equal = <A, B>(proof: Equal<A, B>) => proof;

export function narrows(e: unknown) {
  if (RedmineError.is(e)) {
    equal<typeof e, RedmineError>(true);
    equal<typeof e.data, RedmineErrorData>(true);
  } else {
    equal<typeof e, unknown>(true);
  }
  if (RedmineError.is(e, "validation")) {
    equal<typeof e.data, Extract<RedmineErrorData, { kind: "validation" }>>(true);
  }
  if (RedmineError.is(e, "conflict")) {
    // @ts-expect-error Only the conflict that Redmine answered carries a status.
    void e.data.status;
    if ("status" in e.data) {
      equal<typeof e.data.status, 409 | 422>(true);
    } else {
      equal<typeof e.data.reason, "journals_since" | "journal_unknown">(true);
    }
  }
  equal<typeof e, unknown>(true);
}
