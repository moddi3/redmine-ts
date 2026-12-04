import type { JsonSchema } from "@redmine-ts/sdk/catalog";
import type { Annotations, RedmineTool } from "../../src/index.ts";
// @ts-expect-error the main entry exports no JsonValue
import type { JsonValue } from "../../src/index.ts";

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
const equal = <A, B>(proof: Equal<A, B>) => proof;

export function definitions(tool: RedmineTool) {
  equal<RedmineTool["annotations"], Partial<Annotations> & { title: string }>(true);
  equal<RedmineTool["inputSchema"], JsonSchema>(true);
  equal<RedmineTool["outputSchema"], JsonSchema>(true);
  // @ts-expect-error the schemas are read-only
  const required: Array<string> | undefined = tool.inputSchema.required;
  return required;
}

export type NoJsonValue = JsonValue;
