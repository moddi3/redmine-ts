import { describe, expect, test, vi } from "vite-plus/test";
import { createRedmine, RedmineError } from "../../src/index.ts";

const notFound = (): RedmineError =>
  new RedmineError({ kind: "not_found", status: 404 }, { op: "getIssue", request_id: "req-1" });

async function anotherCopy(): Promise<typeof RedmineError> {
  vi.resetModules();
  const copy = await import("../../src/index.ts");
  return copy.RedmineError;
}

describe("RedmineError.is", () => {
  test("recognises a RedmineError, with or without a kind", () => {
    const error = notFound();
    expect(RedmineError.is(error)).toBe(true);
    expect(RedmineError.is(error, "not_found")).toBe(true);
    expect(RedmineError.is(error, "forbidden")).toBe(false);
  });

  test.each([
    ["an Error", new Error("Redmine answered 404 on getIssue")],
    [
      "a look-alike object",
      { name: "RedmineError", data: { kind: "not_found" }, kind: "not_found" },
    ],
    ["its JSON", notFound().toJSON()],
    ["null", null],
    ["a string", "RedmineError"],
  ])("does not recognise %s", (_what, value) => {
    expect(RedmineError.is(value)).toBe(false);
    expect(RedmineError.is(value, "not_found")).toBe(false);
  });

  test("recognises an error from another copy of the SDK, where instanceof fails", async () => {
    const Other = await anotherCopy();
    expect(Other).not.toBe(RedmineError);
    const error = new Other({ kind: "not_found", status: 404 }, { op: "getIssue" });
    expect(error instanceof RedmineError).toBe(false);
    expect(RedmineError.is(error)).toBe(true);
    expect(RedmineError.is(error, "not_found")).toBe(true);
    expect(Other.is(notFound(), "not_found")).toBe(true);
  });

  test("recognises the brand that every released copy of the SDK sets, so its key never changes", () => {
    const brand = Symbol.for("@redmine-ts/sdk/RedmineError");
    expect(Object.getOwnPropertySymbols(notFound())).toEqual([brand]);
    const released = new Error("Redmine answered 404 on getIssue");
    Object.defineProperty(released, brand, { value: true });
    Object.assign(released, { data: { kind: "not_found", status: 404 } });
    expect(RedmineError.is(released, "not_found")).toBe(true);
  });

  test("does not recognise a structured clone, as before", () => {
    expect(RedmineError.is(structuredClone(notFound()))).toBe(false);
  });
});

test("the mark adds no enumerable property and leaves the JSON as it was", () => {
  const error = notFound();
  expect(Object.keys(error)).toEqual(["name", "data", "op", "request_id"]);
  expect(
    Object.getOwnPropertySymbols(error).filter((symbol) =>
      Object.prototype.propertyIsEnumerable.call(error, symbol),
    ),
  ).toEqual([]);
  expect(JSON.stringify(error)).toBe(
    '{"name":"RedmineError","message":"Redmine answered 404 on getIssue","op":"getIssue","request_id":"req-1","kind":"not_found","status":404}',
  );
});

test("passes through a RedmineError of another SDK copy that the fetch throws", async () => {
  const Other = await anotherCopy();
  const thrown = new Other({ kind: "unauthorized", status: 401 }, { op: "syncIssue" });
  const rm = createRedmine({
    baseUrl: "http://redmine.test",
    auth: { apiKey: "test-key" },
    fetch: () => Promise.reject(thrown),
  });
  await expect(rm.users.current()).rejects.toBe(thrown);
});
