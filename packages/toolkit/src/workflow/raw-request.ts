import { RedmineError } from "@redmine-ts/sdk";
import type { Access } from "@redmine-ts/sdk";
import { z } from "zod";
import { BY_METHOD } from "../catalog-tools.ts";
import type { JsonObject } from "../json.ts";
import { cutText, TextRange, wholeText } from "../text-range.ts";
import { isApiPath } from "../tools.ts";
import type { Annotations, ToolSpec } from "../tools.ts";
import { hasUserText, UNTRUSTED } from "../user-text.ts";
import { defineTool, ToolError } from "./define.ts";
import { invalidInput } from "./invalid-input.ts";

const BY_ACCESS: Readonly<Record<Access, { sends: string; annotations: Annotations }>> = {
  "read-only": {
    sends:
      "This server is read-only: only GET is sent, and any other method is refused before sending.",
    annotations: BY_METHOD.GET.annotations,
  },
  "no-delete": {
    sends:
      "This server refuses DELETE before sending, and an update that makes Redmine delete records, such as blank journal notes; GET, POST, PUT and PATCH are sent otherwise.",
    annotations: { ...BY_METHOD.DELETE.annotations, idempotentHint: false },
  },
  full: {
    sends: "Every method is sent, DELETE included, and Redmine has no undo.",
    annotations: { ...BY_METHOD.DELETE.annotations, idempotentHint: false },
  },
};

const Scalar = z.union([z.string(), z.number(), z.boolean()]);

const Json = z.union([Scalar, z.null(), z.array(z.unknown()), z.record(z.string(), z.unknown())]);

const ResponseRange = TextRange.extend({
  uri: z.null().describe("Always null: no resource holds an API response."),
  hash: z
    .string()
    .describe("Names this version of the whole response; pass it back as response_hash."),
});

export function rawRequestTool(access: Access): ToolSpec {
  const { sends, annotations } = BY_ACCESS[access];
  return defineTool({
    name: "raw_request",
    title: "Send a raw Redmine request",
    description: [
      "Sends one request to any Redmine REST path with this server's credentials.",
      "Prefer the typed tools; use this for plugin endpoints, such as agile_boards.json, and for fields or parameters the typed tools miss.",
      "path is relative to REDMINE_URL with no leading slash, such as issues/7.json; query holds URL parameters; body is any JSON value, sent as is, and not allowed on GET.",
      sends,
      "Returns {response}: the parsed JSON, or null when Redmine sends no body.",
      "A response over the result budget comes as {status, response_text, response_range, message} instead: Redmine's HTTP status, such as 201 for a create, and the part of its compact JSON that fits.",
      "Narrow the request first, with limit and offset, fields or include where the endpoint has them; for the rest of a GET, send it again with response_offset and response_hash from response_range until remaining is 0.",
      ...(access === "read-only"
        ? []
        : ["A write is never sent twice, so the rest of its response is lost."]),
    ].join(" "),
    input: z.strictObject({
      method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
      path: z.string().min(1).describe("Relative to REDMINE_URL, such as issues/7.json."),
      query: z
        .record(z.string(), z.union([Scalar, z.array(z.union([z.string(), z.number()]))]))
        .optional()
        .describe('URL parameters, such as {status_id: "*", limit: 5}.'),
      body: Json.optional().describe('A JSON value, such as {issue: {notes: "Done"}}.'),
      array_format: z
        .enum(["brackets", "comma", "repeat"])
        .optional()
        .describe(
          "How an array in query is written: k[]=a&k[]=b (brackets, the default), k=a,b (comma) or k=a&k=b (repeat).",
        ),
      response_offset: z
        .int()
        .min(0)
        .optional()
        .describe("GET only: response_range.next_offset of the last result; 0 for the start."),
      response_hash: z
        .string()
        .optional()
        .describe(
          "GET only: response_range.hash of the last result. Refused when the response changed since, so the parts join into one response.",
        ),
    }),
    output: z.object({
      response: Json.optional().describe(
        "The parsed JSON response, or null for an empty body. Absent when cut.",
      ),
      status: z
        .int()
        .optional()
        .describe("The HTTP status Redmine answered with, such as 200 or 201. Set when cut."),
      response_text: z
        .string()
        .optional()
        .describe("The part of the response's compact JSON from response_range.offset."),
      response_range: ResponseRange.optional(),
      message: z.string().optional(),
    }),
    tier: "read",
    annotations,
    budgeted: true,
    run: async (
      rm,
      { method, path, query, body, array_format, response_offset, response_hash },
      { budget },
    ) => {
      if (method !== "GET" && (response_offset !== undefined || response_hash !== undefined)) {
        throw invalidInput(
          `response_offset and response_hash page a GET response, and a ${method} is never sent twice, so its response cannot be paged`,
        );
      }
      let status = 0;
      const response = await rm
        .request(
          {
            method,
            path,
            ...(query === undefined ? {} : { query }),
            ...(body === undefined ? {} : { body }),
            ...(array_format === undefined ? {} : { arrayFormat: array_format }),
          },
          { onResponse: (answer) => (status = answer.status) },
        )
        .catch((error: unknown) => {
          if (RedmineError.is(error, "unauthorized") && !isApiPath(path)) {
            throw new ToolError(
              `Redmine answered 401 for ${path}. Redmine accepts API credentials only on its REST formats and answers 401 elsewhere even to valid ones, so end the path in .json, such as issues/7.json.`,
              error.toJSON(),
            );
          }
          throw error;
        });
      const parsed = Json.parse(response ?? null);
      const offset = response_offset ?? 0;
      if (offset === 0 && response_hash === undefined) {
        const whole = { response: parsed };
        if (budget.size(whole) <= budget.bytes) {
          return { structured: whole };
        }
      }
      const whole = await wholeText(JSON.stringify(parsed), null);
      if (response_hash !== undefined && response_hash !== whole.hash) {
        throw new ToolError(
          `The response to GET ${path} changed since the call with response_hash ${response_hash}. Send it again from response_offset 0 without response_hash.`,
          { kind: "text_changed", path, hash: whole.hash },
        );
      }
      const warned = hasUserText(parsed) ? { warning: UNTRUSTED } : {};
      return {
        structured: cutText(
          whole,
          offset,
          budget,
          "response_offset",
          true,
          (part, range, cut): JsonObject =>
            cut
              ? {
                  ...warned,
                  status,
                  response_text: part,
                  response_range: range,
                  message: cutMessage(method, range, budget.bytes),
                }
              : { response: parsed },
        ),
      };
    },
  });
}

function cutMessage(method: string, range: TextRange<null>, budgetBytes: number): string {
  const over = `The response is ${range.total_length} characters of JSON, over the result budget of ${budgetBytes} bytes, so response_text holds part of it.`;
  if (method !== "GET") {
    return `${over} A ${method} is never sent twice, so the rest cannot be read again; read the record with a GET.`;
  }
  if (range.next_offset === null) {
    return `${over} This is the last part.`;
  }
  return `${over} Narrow the request first: limit and offset for a list, fields or fewer include values where the endpoint has them, or a filter. For the rest, send the same request again with response_offset ${range.next_offset} and response_hash ${range.hash}.`;
}
