import { inspect } from "node:util";
import { describe, expect, it } from "vite-plus/test";
import { parseEnvFile } from "../../../../scripts/env-file.ts";

const KEY = "SYNTHETIC-KEY-0123456789abcdef0123";

const SERVER = {
  baseUrl: "http://localhost:3070",
  adminKey: KEY,
  userKey: KEY,
  projectIdentifier: "contract",
  customFields: { Severity: 1, Tags: 2 },
};

/** The error's message, after a check that nothing Node prints for it, its cause included, holds the key. */
function failureOf(text: string): string {
  try {
    parseEnvFile(text);
  } catch (error) {
    expect(inspect(error)).not.toContain("SYNTHETIC");
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error("parseEnvFile accepted the file");
}

const failure = (servers: unknown) => failureOf(JSON.stringify(servers));

describe("parseEnvFile", () => {
  it("reads every server by name", () => {
    expect(parseEnvFile(JSON.stringify({ "7.0": SERVER }))).toEqual(new Map([["7.0", SERVER]]));
  });

  it.each([
    [
      "a missing field",
      { "7.0": { ...SERVER, customFields: undefined } },
      "7.0 is not a server entry of .redmine/env.json: customFields is missing",
    ],
    [
      "fields of the wrong type",
      { "7.0": { ...SERVER, baseUrl: 3070, customFields: { Severity: "1", Tags: null } } },
      "7.0 is not a server entry of .redmine/env.json: baseUrl is a number, not a string, customFields.Severity is a string, not a number, customFields.Tags is null, not a number",
    ],
    [
      "an entry that is not an object",
      { "7.0": [KEY, KEY] },
      "7.0 is not a server entry of .redmine/env.json: it is an array",
    ],
    [
      "a file that is an array",
      [SERVER],
      ".redmine/env.json holds an array, not an object of servers",
    ],
    ["a file that is a string", KEY, ".redmine/env.json holds a string, not an object of servers"],
    ["a file that is null", null, ".redmine/env.json holds null, not an object of servers"],
  ])("names %s and holds no key", (_, servers, message) => {
    expect(failure(servers)).toBe(message);
  });

  it("says a file that is not JSON is not valid JSON and quotes none of it", () => {
    expect(failureOf(`{"7.0":{"adminKey":${KEY}"}}`)).toBe(".redmine/env.json is not valid JSON");
  });
});
