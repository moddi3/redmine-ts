import { expect, test } from "vite-plus/test";
import { withoutUndefined } from "../../src/json.ts";
import type { JsonObject } from "../../src/json.ts";

test("copies a value that reaches itself into a copy that reaches itself", () => {
  const args: JsonObject = { issue_id: 1, gone: undefined };
  args["self"] = args;
  const copy = withoutUndefined(args);
  expect(copy).not.toBe(args);
  expect(Object.keys(copy)).toEqual(["issue_id", "self"]);
  expect(copy["self"]).toBe(copy);
});

test("copies a value shared by two keys once", () => {
  const shared = { id: 1, gone: undefined };
  const copy = withoutUndefined({ a: shared, b: [shared] });
  expect(copy["a"]).toEqual({ id: 1 });
  expect(copy["b"]).toEqual([copy["a"]]);
  expect(Array.isArray(copy["b"]) && copy["b"][0] === copy["a"]).toBe(true);
});
