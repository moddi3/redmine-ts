import { expect, test, vi } from "vite-plus/test";
import { createRedmineTools } from "../src/index.ts";
import type { JsonObject } from "../src/json.ts";
import { asInput } from "./input.ts";

export function leavesOutUndefined(
  missingIssueId: string,
  nestedInclude: string,
  selfInclude: string,
  readsInherited: boolean,
): void {
  const sent: Array<string> = [];
  const tools = createRedmineTools({
    baseUrl: "http://redmine.test",
    auth: { apiKey: "test-key" },
    fetch: (input, init) => {
      const url = new URL(input instanceof Request ? input.url : input);
      const body = typeof init?.body === "string" ? ` ${init.body}` : "";
      sent.push(`${url.pathname}${url.search}${body}`);
      return Promise.resolve(new Response("{}", { status: 404 }));
    },
  });
  const notFound = {
    isError: true,
    content: [
      {
        type: "text",
        text: "Redmine answered 404 for issues_get. Check the ids; the matching list tool returns valid ones.",
      },
      expect.objectContaining({ type: "text" }),
    ],
  };

  test.each([
    ["an optional key", { issue_id: 1, include: undefined }],
    ["an unknown key", { issue_id: 1, bogus: undefined }],
  ])("sends the call when %s is undefined", async (_what, args) => {
    sent.length = 0;
    expect(await tools.call("issues_get", asInput(args))).toEqual(notFound);
    expect(sent).toEqual(["/issues/1.json"]);
  });

  test("refuses an undefined required key as missing, with the text of {}", async () => {
    sent.length = 0;
    const refused = await tools.call("issues_get", asInput({ issue_id: undefined }));
    expect(refused).toEqual(await tools.call("issues_get", {}));
    expect(refused.content[0]).toEqual({ type: "text", text: missingIssueId });
    expect(sent).toEqual([]);
  });

  test("leaves out an undefined key inside a filter", async () => {
    sent.length = 0;
    await tools.call(
      "issues_list",
      asInput({ where: { status_id: "open", tracker_id: undefined } }),
    );
    expect(sent).toEqual(["/issues.json?status_id=o&offset=0&limit=25"]);
  });

  test("refuses an undefined item in a filter's array, without a request", async () => {
    sent.length = 0;
    const result = await tools.call(
      "issues_list",
      asInput({ where: { tracker_id: [1, undefined] } }),
    );
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content[0])).toMatch(
      /^{"type":"text","text":"Invalid input for issues_list: /,
    );
    expect(sent).toEqual([]);
  });

  test("refuses arrays nested 20,000 deep as it refuses them one level deep, without a request", async () => {
    sent.length = 0;
    const result = await tools.call("issues_get", asInput({ issue_id: 1, include: deepArrays() }));
    expect(result).toEqual(await tools.call("issues_get", asInput({ issue_id: 1, include: [[]] })));
    expect(result.content[0]).toEqual({ type: "text", text: nestedInclude });
    expect(sent).toEqual([]);
  });

  test("refuses objects nested 20,000 deep as it refuses them one level deep, without a request", async () => {
    sent.length = 0;
    const result = await tools.call("issues_list", asInput({ where: deepObjects() }));
    expect(result).toEqual(await tools.call("issues_list", asInput({ where: { o: {} } })));
    expect(JSON.stringify(result.content[0])).toContain(
      String.raw`Invalid input for issues_list: unknown filter \"o\"`,
    );
    expect(sent).toEqual([]);
  });

  test("refuses arguments that hold themselves as an unknown argument, without a request", async () => {
    const args: JsonObject = { issue_id: 1 };
    args["self"] = args;
    sent.length = 0;
    const result = await tools.call("issues_get", args);
    expect(result).toEqual(await tools.call("issues_get", asInput({ issue_id: 1, self: {} })));
    expect(result.content[0]).toEqual({
      type: "text",
      text: 'Invalid input for issues_get: unknown argument "self"; issues_get takes issue_id, include, description_offset. Nothing was sent.',
    });
    expect(sent).toEqual([]);
  });

  test("refuses an include that holds itself, without a request", async () => {
    const include: Array<unknown> = ["journals"];
    include.push(include);
    sent.length = 0;
    const result = await tools.call("issues_get", asInput({ issue_id: 1, include }));
    expect(result).toEqual(
      await tools.call("issues_get", asInput({ issue_id: 1, include: ["journals", []] })),
    );
    expect(result.content[0]).toEqual({ type: "text", text: selfInclude });
    expect(sent).toEqual([]);
  });

  test("refuses a filter that holds itself, without a request", async () => {
    const where: JsonObject = { status_id: "open" };
    where["project_id"] = where;
    sent.length = 0;
    const result = await tools.call("issues_list", { where });
    expect(result).toEqual(
      await tools.call("issues_list", { where: { status_id: "open", project_id: {} } }),
    );
    expect(JSON.stringify(result.content[0])).toContain(
      '"text":"Invalid input for issues_list: where.project_id does not take that form. ',
    );
    expect(sent).toEqual([]);
  });

  test.each([
    ["a bigint", { issue_id: 1n }],
    ["a symbol", { issue_id: 1, include: Symbol("journals") }],
    ["a function", { issue_id: 1, include: () => "journals" }],
    ["a bigint in an array", { issue_id: 1, include: [1n] }],
  ])("refuses %s as invalid input, without a request", async (_what, args) => {
    sent.length = 0;
    const result = await tools.call("issues_get", asInput(args));
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content[0])).toMatch(
      /^{"type":"text","text":"Invalid input for issues_get: .+ Nothing was sent\."}$/,
    );
    expect(sent).toEqual([]);
  });

  test("refuses a raw_request body that holds itself, without a request", async () => {
    const body: JsonObject = { issue: { notes: "Done" } };
    body["self"] = body;
    sent.length = 0;
    const result = await tools.call("raw_request", { method: "PUT", path: "issues/1.json", body });
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content[0])).toMatch(
      /^{"type":"text","text":"Invalid input for raw_request: request body is not JSON: /,
    );
    expect(sent).toEqual([]);
  });

  test.each([
    ["an undefined item", ["journals", undefined]],
    ["a hole", Object.assign(["journals"], { length: 2 })],
  ])("refuses %s in include, without a request", async (_what, include) => {
    sent.length = 0;
    const result = await tools.call("issues_get", asInput({ issue_id: 1, include }));
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content[0])).toMatch(
      /^{"type":"text","text":"Invalid input for issues_get: .+ Nothing was sent\."}$/,
    );
    expect(sent).toEqual([]);
  });

  test("leaves an undefined item in a raw_request body for the SDK to refuse", async () => {
    sent.length = 0;
    const body = { issue: { notes: [1, undefined] } };
    const result = await tools.call(
      "raw_request",
      asInput({ method: "PUT", path: "issues/1.json", body }),
    );
    expect(result.content[0]).toEqual({
      type: "text",
      text: "Invalid input for raw_request: request body is not JSON: undefined in an array cannot be sent as JSON. Nothing was sent.",
    });
    expect(sent).toEqual([]);
  });

  test.each([
    ["no other key", { issue_id: 1 }],
    ["an undefined key next to it", { issue_id: 1, extra: undefined }],
  ])("reads include by index, never through its iterator, with %s", async (_what, rest) => {
    const include = ["journals"];
    Object.defineProperty(include, Symbol.iterator, {
      *value() {
        yield "watchers";
      },
    });
    sent.length = 0;
    await tools.call("issues_get", asInput({ ...rest, include }));
    expect(sent).toEqual(["/issues/1.json?include=journals"]);
  });

  test("refuses an unknown key before it reads anything inside it", async () => {
    let reads = 0;
    const { proxy: revoked, revoke } = Proxy.revocable({}, {});
    revoke();
    const values: Array<unknown> = [
      {
        get count() {
          reads += 1;
          return 1;
        },
      },
      {
        get boom() {
          throw new Error("getter boom");
        },
      },
      revoked,
      new Proxy(
        {},
        {
          getPrototypeOf() {
            throw new Error("prototype boom");
          },
        },
      ),
    ];
    for (const bogus of values) {
      sent.length = 0;
      expect((await tools.call("issues_get", asInput({ issue_id: 1, bogus }))).content[0]).toEqual({
        type: "text",
        text: 'Invalid input for issues_get: unknown argument "bogus"; issues_get takes issue_id, include, description_offset. Nothing was sent.',
      });
      expect(sent).toEqual([]);
    }
    expect(reads).toBe(0);
  });

  test("answers invalid input when reading a known key throws, without a request", async () => {
    const { proxy: revoked, revoke } = Proxy.revocable([], {});
    revoke();
    const throwingItem: Array<string> = [];
    Object.defineProperty(throwingItem, 0, {
      enumerable: true,
      get() {
        throw new Error("item boom");
      },
    });
    const throwingGetter = {
      issue_id: 1,
      get include() {
        throw new Error("getter boom");
      },
    };
    const cases: Array<[unknown, string]> = [
      [
        { issue_id: 1, include: revoked },
        "Cannot perform 'IsArray' on a proxy that has been revoked",
      ],
      [{ issue_id: 1, include: throwingItem }, "item boom"],
      [throwingGetter, "getter boom"],
    ];
    for (const [args, message] of cases) {
      sent.length = 0;
      expect((await tools.call("issues_get", asInput(args))).content[0]).toEqual({
        type: "text",
        text: `Invalid input for issues_get: ${message}. Nothing was sent.`,
      });
      expect(sent).toEqual([]);
    }
  });

  test("passes arguments without undefined to the tool as they are", async () => {
    class Args {
      get issue_id(): number {
        return 1;
      }
    }
    class Inherited {
      readonly issue_id = 1;
    }
    Object.defineProperty(Inherited.prototype, "include", {
      value: ["journals"],
      enumerable: true,
    });
    class InheritedWithOffset extends Inherited {
      readonly description_offset = 0;
    }
    sent.length = 0;
    await tools.call("issues_get", asInput(new Args()));
    await tools.call("issues_get", asInput(new Inherited()));
    await tools.call("issues_get", asInput(new InheritedWithOffset()));
    expect(sent).toEqual(
      readsInherited
        ? ["/issues/1.json", "/issues/1.json?include=journals", "/issues/1.json?include=journals"]
        : [],
    );
  });

  test("reads nothing inside a value the schema gives no shape, when the validator refuses", async () => {
    let reads = 0;
    const counted = (): JsonObject => ({
      get notes() {
        reads += 1;
        return "Done";
      },
    });
    sent.length = 0;
    const result = await tools.call(
      "raw_request",
      asInput({
        method: "BOGUS",
        path: "issues/1.json",
        body: { issue: counted(), list: [counted(), counted()], gone: undefined },
      }),
    );
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content[0])).toMatch(
      /^{"type":"text","text":"Invalid input for raw_request: .*method.* Nothing was sent\."}$/,
    );
    expect(sent).toEqual([]);
    expect(reads).toBe(0);
  });

  test("keeps none of the key names that a refused call sends", async () => {
    const spy = vi.spyOn(Map.prototype, "set");
    let stored = new Set<string>();
    const names = Array.from({ length: 50 }, (_, index) => `fresh-${index}`);
    const fresh = (): JsonObject => Object.fromEntries(names.map((name) => [name, {}]));
    try {
      await tools.call("issues_list", { where: fresh() });
      await tools.call("issues_update", { issue_id: "x", custom_fields: [fresh()] });
      stored = new Set(
        spy.mock.calls.flatMap(([key]): Array<string> => (typeof key === "string" ? [key] : [])),
      );
    } finally {
      spy.mockRestore();
    }
    expect(names.filter((name) => stored.has(name))).toEqual([]);
  });
}

const DEPTH = 20_000;

function deepArrays(): Array<unknown> {
  let value: Array<unknown> = [];
  for (let level = 1; level < DEPTH; level += 1) {
    value = [value];
  }
  return value;
}

function deepObjects(): JsonObject {
  let value: JsonObject = {};
  for (let level = 1; level < DEPTH; level += 1) {
    value = { o: value };
  }
  return value;
}
