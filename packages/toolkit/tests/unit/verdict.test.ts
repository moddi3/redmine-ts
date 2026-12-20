import { expect, test, vi } from "vite-plus/test";
import { createToolLayer } from "../../src/tool-layer.ts";

test("refuses an input that the validator calls invalid without a message", async () => {
  const send = vi.fn<typeof fetch>();
  const { call } = createToolLayer(
    { baseUrl: "http://redmine.test", auth: { apiKey: "test-key" }, fetch: send },
    {},
    () => () => ({ valid: false, message: "" }),
  );
  const result = await call("issues_get", { issue_id: 1 });
  expect(result.isError).toBe(true);
  expect(result.content[0]).toEqual({
    type: "text",
    text: "Invalid input for issues_get: . Nothing was sent.",
  });
  expect(send).not.toHaveBeenCalled();
});
