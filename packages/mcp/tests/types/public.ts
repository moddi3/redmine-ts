import type {
  createRedmineMcpHandler,
  createRedmineMcpServer,
  RedmineMcpHandlerOptions,
} from "../../src/index.ts";
// @ts-expect-error The toolkit exports Observation, and the server does not repeat it.
import type { Observation as Repeated } from "../../src/index.ts";
// @ts-expect-error The server takes RedmineToolsOptions from the toolkit, under no other name.
import type { RedmineMcpOptions } from "../../src/index.ts";
import type { Observation, RedmineToolsOptions } from "@redmine-ts/toolkit";

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
const equal = <A, B>(proof: Equal<A, B>) => proof;

export function signatures(): void {
  equal<Parameters<typeof createRedmineMcpServer>[1], RedmineToolsOptions | undefined>(true);
  equal<RedmineToolsOptions["observe"], ((observation: Observation) => void) | undefined>(true);
  equal<Parameters<typeof createRedmineMcpHandler>[0], RedmineMcpHandlerOptions>(true);
}

export type Removed = [Repeated, RedmineMcpOptions];
