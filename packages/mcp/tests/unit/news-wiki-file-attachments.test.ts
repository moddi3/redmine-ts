import { describe, expect, it } from "vite-plus/test";
import { z } from "zod";
import { lastJson } from "../connect.ts";
import { callError, callOk, json, sent, serve } from "./harness.ts";
import type { Routes, Seen } from "./harness.ts";

const UploadSchema = z.looseObject({
  token: z.string(),
  filename: z.string().optional(),
  description: z.string().optional(),
});

type Upload = z.infer<typeof UploadSchema>;

interface Attached {
  ok?: true;
  title?: string;
  attachments?: unknown;
  not_attached?: unknown;
  attachments_unread?: unknown;
}

const ME = { id: 1, name: "Redmine Admin" };

const UPLOADED = new Map([
  [144, "p.txt"],
  [145, "q.txt"],
]);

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

const OLDER = redmineFile(30, "older.log");

function attached(uploads: ReadonlyArray<Upload>, attach: (upload: Upload) => boolean) {
  return uploads.flatMap((upload) => {
    if (!attach(upload)) {
      return [];
    }
    const id = Number(upload.token.split(".")[0]);
    const filename = upload.filename?.trim()
      ? upload.filename.replaceAll(":", "_")
      : UPLOADED.get(id)!;
    return [redmineFile(id, filename, upload.description)];
  });
}

const uploadsIn = (request: Seen, envelope: string): Array<Upload> =>
  z
    .looseObject({ [envelope]: z.looseObject({ uploads: z.array(UploadSchema).optional() }) })
    .parse(request.body)[envelope]?.uploads ?? [];

const P = { token: "144.0a1b", filename: "p.txt" };
const Q = { token: "145.2c3d", filename: "q:2.txt", description: "Second run" };

const failed = () => json({ errors: ["Internal error"] }, 500);

const REFUSED: Array<[string, Array<Record<string, string>>, string]> = [
  ["no token", [P, { filename: "r.txt" }], "uploads[1] has no token"],
  ["a token Redmine cannot read", [{ token: "1.unknown" }], "uploads[0].token"],
  [
    "the same file under a token with a leading zero",
    [P, { token: "0144.0a1b" }],
    "uploads[1] names the file of uploads[0]",
  ],
  [
    "a description over 255 characters",
    [{ ...P, description: "d".repeat(256) }],
    "uploads[0].description is 256 characters",
  ],
];

describe("news_update with uploads", () => {
  function redmine({
    attach = () => true,
    put,
    get,
  }: { attach?: (upload: Upload) => boolean; put?: () => Response; get?: () => Response } = {}) {
    const files = [OLDER];
    const routes: Routes = {
      "PUT /news/5.json": (request) => {
        if (put) {
          return put();
        }
        files.push(...attached(uploadsIn(request, "news"), attach));
        return new Response(null, { status: 204 });
      },
      "GET /news/5.json": () =>
        get?.() ?? json({ news: { id: 5, title: "Release", attachments: files } }),
    };
    return routes;
  }

  it("returns the files in the order of uploads, from one read after the write", async () => {
    const { client, seen } = await serve(redmine());
    const result = await callOk<Attached>(client, "news_update", { news_id: 5, uploads: [Q, P] });
    expect(result.structuredContent).toEqual({
      ok: true,
      attachments: [listed(145, "q_2.txt", "Second run"), listed(144, "p.txt")],
      warning: expect.any(String),
    });
    expect(sent(seen)).toEqual(["PUT /news/5.json", "GET /news/5.json?include=attachments"]);
  });

  it("names by index in not_attached a file Redmine drops", async () => {
    const { client } = await serve(redmine({ attach: (upload) => upload.filename !== "logs/" }));
    const result = await callOk<Attached>(client, "news_update", {
      news_id: 5,
      uploads: [{ ...P, filename: "logs/" }, Q],
    });
    expect(result.structuredContent).toEqual({
      ok: true,
      attachments: [listed(145, "q_2.txt", "Second run")],
      not_attached: [0],
      warning: expect.any(String),
    });
  });

  it("says the files are unknown when the read after the write fails, and sends the write once", async () => {
    const { client, seen } = await serve(redmine({ get: failed }));
    const result = await callOk<Attached>(client, "news_update", { news_id: 5, uploads: [P] });
    expect(result.structuredContent).toEqual({
      ok: true,
      attachments_unread: expect.stringContaining("reading the news back failed"),
    });
    expect(sent(seen).filter((line) => line.startsWith("PUT"))).toHaveLength(1);
  });

  it("reads nothing when Redmine refuses the write", async () => {
    const put = () => json({ errors: ["1 file(s) could not be saved."] }, 422);
    const { client, seen } = await serve(redmine({ put }));
    const result = await callError(client, "news_update", { news_id: 5, uploads: [P] });
    expect(lastJson(result)).toMatchObject({ status: 422 });
    expect(sent(seen)).toEqual(["PUT /news/5.json"]);
  });

  it("reads nothing without uploads", async () => {
    const { client, seen } = await serve(redmine());
    const result = await callOk<Attached>(client, "news_update", { news_id: 5, title: "New" });
    expect(result.structuredContent).toEqual({ ok: true });
    expect(sent(seen)).toEqual(["PUT /news/5.json"]);
  });

  it.each(REFUSED)(
    "refuses an entry with %s before anything is sent",
    async (_, uploads, message) => {
      const { client, seen } = await serve(redmine());
      const result = await callError(client, "news_update", { news_id: 5, uploads });
      expect(lastJson(result)).toMatchObject({
        kind: "invalid_input",
        detail: expect.stringContaining(message),
      });
      expect(seen).toEqual([]);
    },
  );
});

describe("news_create with uploads", () => {
  interface News {
    id: number;
    title: string;
    attachments: Array<ReturnType<typeof redmineFile>>;
  }

  function redmine({
    attach = () => true,
    alongside = [],
    list,
  }: {
    attach?: (upload: Upload) => boolean;
    alongside?: Array<News>;
    list?: (call: number) => Response | undefined;
  } = {}) {
    const news: Array<News> = [{ id: 7, title: "Release", attachments: [OLDER] }];
    let lists = 0;
    const routes: Routes = {
      "GET /projects/web/news.json": () =>
        list?.(++lists) ??
        json({
          news: news.toReversed().map(({ attachments: _, ...item }) => item),
          total_count: news.length,
          offset: 0,
          limit: 25,
        }),
      "POST /projects/web/news.json": (request) => {
        const body = z.looseObject({ news: z.looseObject({ title: z.string() }) });
        news.push(...alongside, {
          id: 9,
          title: body.parse(request.body).news.title,
          attachments: attached(uploadsIn(request, "news"), attach),
        });
        return new Response(null, { status: 204 });
      },
    };
    for (const id of [7, 8, 9]) {
      routes[`GET /news/${id}.json`] = () => json({ news: news.find((item) => item.id === id) });
    }
    return routes;
  }

  const CREATE = { project_id: "web", title: "Release", description: "Notes" };

  it("finds the new news among those created since, and returns its files in the order of uploads", async () => {
    const { client, seen } = await serve(redmine());
    const result = await callOk<Attached>(client, "news_create", { ...CREATE, uploads: [Q, P] });
    expect(result.structuredContent).toEqual({
      ok: true,
      attachments: [listed(145, "q_2.txt", "Second run"), listed(144, "p.txt")],
      warning: expect.any(String),
    });
    expect(sent(seen)).toEqual([
      "GET /projects/web/news.json?offset=0&limit=1",
      "POST /projects/web/news.json",
      "GET /projects/web/news.json?offset=0&limit=25",
      "GET /news/9.json?include=attachments",
    ]);
  });

  it("reads each news with the same title created at the same time, and only the new one holds the files", async () => {
    const twin = { id: 8, title: "Release", attachments: [redmineFile(40, "twin.log")] };
    const { client, seen } = await serve(
      redmine({ alongside: [twin], attach: (upload) => upload.filename !== "logs/" }),
    );
    const result = await callOk<Attached>(client, "news_create", {
      ...CREATE,
      uploads: [P, { ...Q, filename: "logs/" }],
    });
    expect(result.structuredContent).toEqual({
      ok: true,
      attachments: [listed(144, "p.txt")],
      not_attached: [1],
    });
    expect(sent(seen).slice(3).toSorted()).toEqual([
      "GET /news/8.json?include=attachments",
      "GET /news/9.json?include=attachments",
    ]);
  });

  it.each([
    ["the read before the write fails", (call: number) => (call === 1 ? failed() : undefined)],
    ["the read after the write fails", (call: number) => (call === 2 ? failed() : undefined)],
  ])("says the files are unknown when %s, and sends the write once", async (_, list) => {
    const { client, seen } = await serve(redmine({ list }));
    const result = await callOk<Attached>(client, "news_create", { ...CREATE, uploads: [P] });
    expect(result.structuredContent).toEqual({
      ok: true,
      attachments_unread: expect.stringContaining("reading the news back failed"),
    });
    expect(sent(seen).filter((line) => line.startsWith("POST"))).toHaveLength(1);
  });

  it("says no news turned up when none with the title is newer than the read before", async () => {
    const list = (call: number) =>
      call === 2
        ? json({ news: [{ id: 7, title: "Release" }], total_count: 1, offset: 0, limit: 25 })
        : undefined;
    const { client } = await serve(redmine({ list }));
    const result = await callOk<Attached>(client, "news_create", { ...CREATE, uploads: [P] });
    expect(result.structuredContent).toEqual({
      ok: true,
      attachments_unread: expect.stringContaining('no news titled "Release" turned up'),
    });
  });

  it("finds the first news of a project", async () => {
    const list = (call: number) =>
      call === 1 ? json({ news: [], total_count: 0, offset: 0, limit: 1 }) : undefined;
    const { client } = await serve(redmine({ list }));
    const result = await callOk<Attached>(client, "news_create", { ...CREATE, uploads: [P] });
    expect(result.structuredContent).toMatchObject({ attachments: [listed(144, "p.txt")] });
  });

  it("reads only the news with its title", async () => {
    const other = { id: 8, title: "Roadmap", attachments: [] };
    const { client, seen } = await serve(redmine({ alongside: [other] }));
    await callOk<Attached>(client, "news_create", { ...CREATE, uploads: [P] });
    expect(sent(seen).slice(3)).toEqual(["GET /news/9.json?include=attachments"]);
  });

  it("reads nothing without uploads", async () => {
    const { client, seen } = await serve(redmine());
    const result = await callOk<Attached>(client, "news_create", CREATE);
    expect(result.structuredContent).toEqual({ ok: true });
    expect(sent(seen)).toEqual(["POST /projects/web/news.json"]);
  });

  it.each(REFUSED)(
    "refuses an entry with %s before anything is sent",
    async (_, uploads, message) => {
      const { client, seen } = await serve(redmine());
      const result = await callError(client, "news_create", { ...CREATE, uploads });
      expect(lastJson(result)).toMatchObject({
        kind: "invalid_input",
        detail: expect.stringContaining(message),
      });
      expect(seen).toEqual([]);
    },
  );
});

describe("wiki_update with uploads", () => {
  const PAGE = {
    title: "Setup",
    text: "Steps",
    version: 1,
    author: ME,
    comments: null,
    created_on: "2026-12-18T10:00:00Z",
    updated_on: "2026-12-18T10:00:00Z",
  };

  function redmine({
    exists = true,
    attach = () => true,
    get,
  }: { exists?: boolean; attach?: (upload: Upload) => boolean; get?: () => Response } = {}) {
    const files = exists ? [OLDER] : [];
    const page = (request: Seen) => {
      const include = request.url.searchParams.get("include")?.split(",") ?? [];
      return { ...PAGE, ...(include.includes("attachments") ? { attachments: files } : {}) };
    };
    const routes: Routes = {
      "PUT /projects/web/wiki/Setup.json": (request) => {
        files.push(...attached(uploadsIn(request, "wiki_page"), attach));
        return exists
          ? new Response(null, { status: 204 })
          : json({ wiki_page: page(request) }, 201);
      },
      "GET /projects/web/wiki/Setup.json": (request) =>
        get?.() ?? json({ wiki_page: page(request) }),
      "GET /projects/web/wiki/Install.json": (request) => json({ wiki_page: page(request) }),
    };
    return routes;
  }

  const UPDATE = { project_id: "web", wiki_page_title: "Setup", text: "Steps" };

  it("returns the files of a new page from the 201 response, with no other request", async () => {
    const { client, seen } = await serve(redmine({ exists: false }));
    const result = await callOk<Attached>(client, "wiki_update", { ...UPDATE, uploads: [Q, P] });
    expect(result.structuredContent).toMatchObject({
      title: "Setup",
      attachments: [listed(145, "q_2.txt", "Second run"), listed(144, "p.txt")],
      warning: expect.any(String),
    });
    expect(result.structuredContent).not.toHaveProperty("not_attached");
    expect(sent(seen)).toEqual(["PUT /projects/web/wiki/Setup.json?include=attachments"]);
  });

  it("returns the files of an updated page from one read after the 204", async () => {
    const { client, seen } = await serve(redmine());
    const result = await callOk<Attached>(client, "wiki_update", { ...UPDATE, uploads: [Q, P] });
    expect(result.structuredContent).toEqual({
      ok: true,
      attachments: [listed(145, "q_2.txt", "Second run"), listed(144, "p.txt")],
      warning: expect.any(String),
    });
    expect(sent(seen)).toEqual([
      "PUT /projects/web/wiki/Setup.json?include=attachments",
      "GET /projects/web/wiki/Setup.json?include=attachments",
    ]);
  });

  it("reads a renamed page under its new title", async () => {
    const { client, seen } = await serve(redmine());
    await callOk<Attached>(client, "wiki_update", { ...UPDATE, title: "Install", uploads: [P] });
    expect(sent(seen).at(-1)).toBe("GET /projects/web/wiki/Install.json?include=attachments");
  });

  it("reads the page a redirected title points at", async () => {
    const routes = redmine();
    routes["GET /projects/web/wiki/Setup.json"] = () =>
      new Response("", {
        status: 302,
        headers: { location: "http://redmine.test/projects/web/wiki/Install" },
      });
    const { client, seen } = await serve(routes);
    const result = await callOk<Attached>(client, "wiki_update", { ...UPDATE, uploads: [P] });
    expect(result.structuredContent).toMatchObject({ attachments: [listed(144, "p.txt")] });
    expect(sent(seen).slice(1)).toEqual([
      "GET /projects/web/wiki/Setup.json?include=attachments",
      "GET /projects/web/wiki/Install.json?include=attachments",
    ]);
  });

  it.each([true, false])(
    "names by index in not_attached a file Redmine drops, when the page exists: %s",
    async (exists) => {
      const { client } = await serve(
        redmine({ exists, attach: (upload) => upload.filename !== "logs/" }),
      );
      const result = await callOk<Attached>(client, "wiki_update", {
        ...UPDATE,
        uploads: [{ ...P, filename: "logs/" }, Q],
      });
      expect(result.structuredContent).toMatchObject({
        attachments: [listed(145, "q_2.txt", "Second run")],
        not_attached: [0],
      });
    },
  );

  it("says the files are unknown when the read after the 204 fails", async () => {
    const { client, seen } = await serve(redmine({ get: failed }));
    const result = await callOk<Attached>(client, "wiki_update", { ...UPDATE, uploads: [P] });
    expect(result.structuredContent).toEqual({
      ok: true,
      attachments_unread: expect.stringContaining("reading the page back failed"),
    });
    expect(sent(seen).filter((line) => line.startsWith("PUT"))).toHaveLength(1);
  });

  it("lists the files of a page as issue_context does, with include attachments and no uploads", async () => {
    const routes: Routes = {
      "PUT /projects/web/wiki/Setup.json": () =>
        json({ wiki_page: { ...PAGE, attachments: [OLDER] } }, 201),
    };
    const { client } = await serve(routes);
    const result = await callOk<Attached>(client, "wiki_update", {
      ...UPDATE,
      include: ["attachments"],
    });
    expect(result.structuredContent).toMatchObject({
      title: "Setup",
      attachments: [listed(30, "older.log")],
    });
  });

  it("asks for nothing more without uploads", async () => {
    const { client, seen } = await serve(redmine());
    const result = await callOk<Attached>(client, "wiki_update", UPDATE);
    expect(result.structuredContent).toEqual({ ok: true });
    expect(sent(seen)).toEqual(["PUT /projects/web/wiki/Setup.json"]);
  });

  it.each(REFUSED)(
    "refuses an entry with %s before anything is sent",
    async (_, uploads, message) => {
      const { client, seen } = await serve(redmine());
      const result = await callError(client, "wiki_update", { ...UPDATE, uploads });
      expect(lastJson(result)).toMatchObject({
        kind: "invalid_input",
        detail: expect.stringContaining(message),
      });
      expect(seen).toEqual([]);
    },
  );
});

describe("files_create", () => {
  function redmine({ post, get }: { post?: () => Response; get?: () => Response } = {}) {
    let file: ReturnType<typeof redmineFile> | undefined;
    const routes: Routes = {
      "POST /projects/web/files.json": (request) => {
        if (post) {
          return post();
        }
        const body = z.looseObject({ file: UploadSchema }).parse(request.body);
        [file] = attached([body.file], () => true);
        return new Response(null, { status: 204 });
      },
      "GET /attachments/144.json": () => get?.() ?? json({ attachment: file }),
    };
    return routes;
  }

  it("returns the file it attached, from one read of it by the id in its token", async () => {
    const { client, seen } = await serve(redmine());
    const result = await callOk<Attached>(client, "files_create", {
      project_id: "web",
      token: P.token,
      filename: "re:named.txt",
      description: "Build",
    });
    expect(result.structuredContent).toEqual({
      ok: true,
      attachments: [listed(144, "re_named.txt", "Build")],
      warning: expect.any(String),
    });
    expect(sent(seen)).toEqual(["POST /projects/web/files.json", "GET /attachments/144.json"]);
  });

  it("passes Redmine's 404 for a file it does not attach through, and reads nothing", async () => {
    const { client, seen } = await serve(
      redmine({ post: () => new Response(null, { status: 404 }) }),
    );
    const result = await callError(client, "files_create", { project_id: "web", token: P.token });
    expect(lastJson(result)).toMatchObject({ status: 404 });
    expect(sent(seen)).toEqual(["POST /projects/web/files.json"]);
  });

  it("says the file is unknown when the read after the write fails", async () => {
    const { client } = await serve(redmine({ get: failed }));
    const result = await callOk<Attached>(client, "files_create", {
      project_id: "web",
      token: P.token,
    });
    expect(result.structuredContent).toEqual({
      ok: true,
      attachments_unread: expect.stringContaining("reading it back failed"),
    });
  });

  it.each([
    ["an empty token", { token: "" }, "the file has no token"],
    ["a token Redmine cannot read", { token: "1.unknown" }, "token is not a token"],
    [
      "a description over 255 characters",
      { token: P.token, description: "d".repeat(256) },
      "description is 256 characters",
    ],
  ])("refuses %s before anything is sent", async (_, file, message) => {
    const { client, seen } = await serve(redmine());
    const result = await callError(client, "files_create", { project_id: "web", ...file });
    expect(lastJson(result)).toMatchObject({
      kind: "invalid_input",
      detail: expect.stringContaining(message),
    });
    expect(seen).toEqual([]);
  });
});

describe("the upload tools on a server without write access", () => {
  it.each([
    ["news_create", { project_id: "web", title: "Release", description: "Notes", uploads: [{}] }],
    ["news_update", { news_id: 5, uploads: [{}] }],
    ["wiki_update", { project_id: "web", wiki_page_title: "Setup", text: "Steps", uploads: [{}] }],
    ["files_create", { project_id: "web", token: "" }],
  ])("%s refuses the write before it checks uploads", async (tool, args) => {
    const { client, seen } = await serve({}, { access: "read-only" });
    const result = await callError(client, tool, args);
    expect(lastJson(result)).toMatchObject({ kind: "access_denied" });
    expect(seen).toEqual([]);
  });
});
