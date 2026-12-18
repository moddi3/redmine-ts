import { describe, expect, it } from "vite-plus/test";
import { z } from "zod";
import { lastJson } from "../connect.ts";
import { callError, callOk, json, sent, serve } from "./harness.ts";
import type { Routes } from "./harness.ts";

const UploadSchema = z.looseObject({
  token: z.string(),
  filename: z.string().optional(),
  description: z.string().optional(),
});

type Upload = z.infer<typeof UploadSchema>;

const PostBody = z.looseObject({
  issue: z.looseObject({ uploads: z.array(UploadSchema).optional() }),
});

interface Created {
  id: number;
  attachments?: unknown;
  not_attached?: unknown;
}

const ME = { id: 1, name: "Redmine Admin" };

const UPLOADED = new Map([
  [144, "p.txt"],
  [145, "q.txt"],
]);

const ISSUE = {
  id: 9,
  project: { id: 1, name: "Web" },
  tracker: { id: 1, name: "Bug" },
  status: { id: 1, name: "New", is_closed: false },
  priority: { id: 2, name: "Normal" },
  author: ME,
  subject: "Login fails",
  description: "",
  start_date: "2026-12-18",
  due_date: null,
  done_ratio: 0,
  is_private: false,
  estimated_hours: null,
  total_estimated_hours: null,
  custom_fields: [],
  created_on: "2026-12-18T10:00:00Z",
  updated_on: "2026-12-18T10:00:00Z",
  closed_on: null,
};

/** Redmine's own form of a file in the 201 response, which issue_context lists in a shorter one. */
const redmineFile = (id: number, filename: string, description = "") => ({
  id,
  filename,
  filesize: 10 + id,
  content_type: "text/plain",
  description,
  content_url: `http://redmine.test/attachments/download/${id}/${filename}`,
  author: ME,
  created_on: "2026-12-18T10:00:00Z",
});

const listed = (id: number, filename: string, description?: string) => ({
  id,
  filename,
  filesize: 10 + id,
  content_type: "text/plain",
  ...(description ? { description } : {}),
});

/** Answers as Redmine 6.1 and 7.0 do: with include=attachments, the files it attached, in the order of uploads. */
function redmine({
  attach = () => true,
  post,
}: {
  attach?: (upload: Upload) => boolean;
  post?: () => Response;
} = {}): Routes {
  return {
    "POST /issues.json": (request) => {
      if (post) {
        return post();
      }
      const include = request.url.searchParams.get("include")?.split(",") ?? [];
      const uploads = PostBody.parse(request.body).issue.uploads ?? [];
      const files = uploads.filter(attach).map((upload) => {
        const id = Number(upload.token.split(".")[0]);
        const filename = upload.filename?.trim() ? upload.filename : UPLOADED.get(id)!;
        return redmineFile(id, filename, upload.description);
      });
      return json(
        { issue: { ...ISSUE, ...(include.includes("attachments") ? { attachments: files } : {}) } },
        201,
      );
    },
  };
}

const P = { token: "144.0a1b", filename: "p.txt" };
const Q = { token: "145.2c3d", filename: "q.txt", description: "Second run" };
const CREATE = { project_id: 1, subject: "Login fails" };

describe("the files issues_create with uploads attached", () => {
  it("come in the order of uploads, from the create's own response", async () => {
    const { client, seen } = await serve(redmine());
    const result = await callOk<Created>(client, "issues_create", { ...CREATE, uploads: [Q, P] });
    expect(result.structuredContent.id).toBe(9);
    expect(result.structuredContent.attachments).toEqual([
      listed(145, "q.txt", "Second run"),
      listed(144, "p.txt"),
    ]);
    expect(result.structuredContent).not.toHaveProperty("not_attached");
    expect(sent(seen)).toEqual(["POST /issues.json?include=attachments"]);
  });

  it("keep the associations the caller asked for", async () => {
    const { client, seen } = await serve(redmine());
    await callOk<Created>(client, "issues_create", {
      ...CREATE,
      include: ["watchers"],
      uploads: [P],
    });
    expect(sent(seen)).toEqual(["POST /issues.json?include=watchers%2Cattachments"]);
  });

  it("name by index in not_attached a file Redmine drops", async () => {
    const routes = redmine({ attach: (upload) => upload.filename !== "logs/" });
    const { client } = await serve(routes);
    const result = await callOk<Created>(client, "issues_create", {
      ...CREATE,
      uploads: [P, { ...Q, filename: "logs/" }],
    });
    expect(result.structuredContent.attachments).toEqual([listed(144, "p.txt")]);
    expect(result.structuredContent.not_attached).toEqual([1]);
  });

  it("are an empty list with every index in not_attached when Redmine drops them all", async () => {
    const { client } = await serve(redmine({ attach: () => false }));
    const result = await callOk<Created>(client, "issues_create", { ...CREATE, uploads: [P, Q] });
    expect(result.structuredContent).toMatchObject({ attachments: [], not_attached: [0, 1] });
  });

  it("are not asked for without uploads", async () => {
    const { client, seen } = await serve(redmine());
    const result = await callOk<Created>(client, "issues_create", { ...CREATE, uploads: [] });
    expect(result.structuredContent).not.toHaveProperty("attachments");
    expect(sent(seen)).toEqual(["POST /issues.json"]);
  });

  it("pass Redmine's refusal through", async () => {
    const routes = redmine({
      post: () => json({ errors: ["1 file(s) could not be saved."] }, 422),
    });
    const { client, seen } = await serve(routes);
    const result = await callError(client, "issues_create", { ...CREATE, uploads: [P] });
    expect(lastJson(result)).toMatchObject({ status: 422 });
    expect(sent(seen)).toEqual(["POST /issues.json?include=attachments"]);
  });
});

describe("issues_create with include attachments and no uploads", () => {
  it("lists every file as issue_context does", async () => {
    const routes: Routes = {
      "POST /issues.json": () =>
        json({ issue: { ...ISSUE, attachments: [redmineFile(30, "older.log", "Copied")] } }, 201),
    };
    const { client, seen } = await serve(routes);
    const result = await callOk<Created>(client, "issues_create", {
      ...CREATE,
      copy_from: 4,
      copy_attachments: 1,
      include: ["attachments"],
    });
    expect(result.structuredContent.attachments).toEqual([listed(30, "older.log", "Copied")]);
    expect(result.structuredContent).not.toHaveProperty("not_attached");
    expect(sent(seen)).toEqual([
      "POST /issues.json?include=attachments&copy_from=4&copy_attachments=1",
    ]);
  });

  it("lists the other files after the uploaded ones when uploads come too", async () => {
    const routes: Routes = {
      "POST /issues.json": () =>
        json(
          {
            issue: {
              ...ISSUE,
              attachments: [redmineFile(30, "older.log", "Copied"), redmineFile(144, "p.txt")],
            },
          },
          201,
        ),
    };
    const { client, seen } = await serve(routes);
    const result = await callOk<Created>(client, "issues_create", {
      ...CREATE,
      copy_from: 4,
      copy_attachments: 1,
      include: ["attachments"],
      uploads: [P],
    });
    expect(result.structuredContent.attachments).toEqual([
      listed(144, "p.txt"),
      listed(30, "older.log", "Copied"),
    ]);
    expect(result.structuredContent).not.toHaveProperty("not_attached");
    expect(sent(seen)).toEqual([
      "POST /issues.json?include=attachments&copy_from=4&copy_attachments=1",
    ]);
  });
});

describe("issues_create on a server without write access", () => {
  it("refuses the write before it checks uploads", async () => {
    const { client, seen } = await serve(redmine(), { access: "read-only" });
    const result = await callError(client, "issues_create", { ...CREATE, uploads: [{}] });
    expect(lastJson(result)).toMatchObject({ kind: "access_denied" });
    expect(sent(seen)).toEqual([]);
  });
});
