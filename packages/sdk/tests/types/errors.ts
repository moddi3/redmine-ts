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
  equal<typeof e, unknown>(true);
}
