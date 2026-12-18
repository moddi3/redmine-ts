import { RedmineError } from "@redmine-ts/sdk";

export function invalidInput(detail: string): RedmineError {
  return new RedmineError({ kind: "invalid_input", detail });
}
