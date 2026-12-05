import { expect, test } from "vite-plus/test";
import { createRedmineTools } from "../src/index.ts";
import { asInput } from "./input.ts";

/** Registers the same `undefined` cases for whichever validator the calling file mocks in. */
export function leavesOutUndefined(missingIssueId: string): void {
  const sent: Array<string> = [];
  const tools = createRedmineTools({
    baseUrl: "http://redmine.test",
    auth: { apiKey: "test-key" },
    fetch: (input) => {
      const url = new URL(input instanceof Request ? input.url : input);
      sent.push(`${url.pathname}${url.search}`);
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

  test("reads an undefined array item as null and refuses it without a request", async () => {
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
}
