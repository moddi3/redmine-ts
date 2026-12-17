import type { ContentBlock } from "@modelcontextprotocol/server";
import { RedmineError, VERSIONS } from "@redmine-ts/sdk";
import { z } from "zod";
import { portable } from "../portable.ts";
import type { Annotations, Client, Schema, Tier, ToolContext, ToolSpec } from "../tools.ts";
import { allowWarning } from "../user-text.ts";
import type { JsonObject } from "../json.ts";

export interface WorkflowTool<I extends z.ZodObject, O extends z.ZodObject> {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly input: I;
  readonly output: O;
  readonly annotations: Annotations;
  readonly tier: Tier;
  readonly budgeted?: boolean;
  readonly reusedAsInput?: boolean;
  readonly run: (
    rm: Client,
    input: z.output<I>,
    context: ToolContext,
  ) => Promise<{ structured: z.output<O>; extra?: ReadonlyArray<ContentBlock> }>;
}

export const WORKFLOW_GROUP = "workflow";

export function defineTool<I extends z.ZodObject, O extends z.ZodObject>(
  tool: WorkflowTool<I, O>,
): ToolSpec {
  const { input, output, run, ...rest } = tool;
  const outputSchema = jsonSchema(output, "output");
  return {
    ...rest,
    group: WORKFLOW_GROUP,
    inputSchema: jsonSchema(input, "input"),
    outputSchema: tool.reusedAsInput ? outputSchema : allowWarning(outputSchema),
    since: VERSIONS[0],
    until: null,
    run: (rm, args, context) => run(rm, input.parse(args), context),
  };
}

/** z.int() bounds every integer to the safe range, which tells an agent nothing. */
export function jsonSchema(schema: z.ZodObject, io: "input" | "output"): Schema {
  return portable(
    z.toJSONSchema(schema, {
      io,
      override: ({ jsonSchema: node }) => {
        if (node.maximum === Number.MAX_SAFE_INTEGER) {
          delete node.maximum;
        }
        if (node.minimum === Number.MIN_SAFE_INTEGER) {
          delete node.minimum;
        }
      },
    }),
  );
}

export class ToolError extends Error {
  override readonly name = "ToolError";
  readonly data: JsonObject;

  constructor(message: string, data: JsonObject) {
    super(message);
    this.data = data;
  }
}

export function invalidInput(detail: string): RedmineError {
  return new RedmineError({ kind: "invalid_input", detail });
}

export async function bestEffort<T>(load: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (error instanceof RedmineError) {
      return fallback;
    }
    throw error;
  }
}
