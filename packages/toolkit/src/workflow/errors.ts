import { RedmineError } from "@redmine-ts/sdk";
import type { JsonObject } from "../json.ts";

export class ToolError extends Error {
  override readonly name = "ToolError";
  readonly data: JsonObject;

  constructor(message: string, data: JsonObject) {
    super(message);
    this.data = data;
  }
}

export async function bestEffort<T>(load: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (RedmineError.is(error)) {
      return fallback;
    }
    throw error;
  }
}
