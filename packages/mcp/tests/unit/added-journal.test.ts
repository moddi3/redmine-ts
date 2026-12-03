import { describe, expect, it } from "vite-plus/test";
import { lastJson } from "../connect.ts";
import { callError, callOk, json, sent, serve } from "./harness.ts";
import type { Route, Seen } from "./harness.ts";

interface Detail {
  property: string;
  name: string;
  old_value: string | null;
  new_value: string | null;
}

interface Journal {
  id: number;
  user: { id: number; name: string };
  notes: string | null;
  private_notes: boolean;
  created_on: string;
  updated_on: string;
  details: Detail[];
}

interface Upload {
  token: string;
  filename: string;
  content_type?: string;
  description?: string;
}

const ME = { id: 1, name: "Redmine Admin" };
const OTHER = { id: 2, name: "John Smith" };

const journal = (
  id: number,
  user: Journal["user"],
  notes: string | null,
  private_notes = false,
  details: Detail[] = [],
): Journal => ({
  id,
  user,
  notes,
  private_notes,
  created_on: "2026-10-30T10:00:00Z",
  updated_on: "2026-10-30T10:00:00Z",
  details,
});

type Add = (
  user: Journal["user"],
  notes: string | null,
  private_notes?: boolean,
  uploads?: readonly Upload[],
) => void;

type Sent = { notes?: string; private_notes?: boolean; uploads?: Upload[] };

const TOOLS = {
  issues_update: { issue_id: 7 },
  issues_transition: { issue_id: 7, status: 3 },
} as const;

function redmine(
  journals: Journal[],
  {
    onPut = (body, add) => {
      const uploads = body.uploads ?? [];
      // As Redmine 6.1 and 7.0 do, private notes with changes become two journals: the changes in a
      // public one without notes, then the notes alone.
      if (body.private_notes && uploads.length > 0) {
        add(ME, null, false, uploads);
        add(ME, body.notes ?? "", true);
      } else if (body.notes || uploads.length > 0) {
        add(ME, body.notes ?? "", body.private_notes, uploads);
      }
    },
    visible = () => true,
    afterPut = {},
  }: {
    onPut?: (body: Sent, add: Add) => void;
    visible?: (journal: Journal) => boolean;
    afterPut?: Record<string, Route>;
  } = {},
): Record<string, Route> {
  let next = 50;
  let nextFile = 90;
  let written = false;
  const attachments: Record<string, unknown>[] = [];
  const add: Add = (user, notes, private_notes = false, uploads = []) => {
    const details = uploads.map((upload) => {
      const id = nextFile++;
      attachments.push({
        id,
        filename: upload.filename,
        filesize: upload.token.length,
        content_type: upload.content_type ?? "text/plain",
        description: upload.description ?? "",
        author: user,
        created_on: "2026-10-30T10:00:00Z",
      });
      return {
        property: "attachment",
        name: String(id),
        old_value: null,
        new_value: upload.filename,
      };
    });
    journals.push(journal(next++, user, notes, private_notes, details));
  };
  const routes: Record<string, Route> = {
    "GET /users/current.json": () =>
      json({ user: { ...ME, login: "admin", firstname: "Redmine", lastname: "Admin" } }),
    "GET /issue_statuses.json": () =>
      json({
        issue_statuses: [
          { id: 2, name: "In Progress", is_closed: false },
          { id: 3, name: "Resolved", is_closed: false },
        ],
      }),
    "GET /issues/7.json": ({ url }: Seen) =>
      json({
        issue: {
          ...(url.searchParams.get("include")?.split(",").includes("attachments")
            ? { attachments }
            : {}),
          id: 7,
          subject: "Login fails",
          status: { id: 2, name: "In Progress", is_closed: false },
          allowed_statuses: [
            { id: 2, name: "In Progress", is_closed: false },
            { id: 3, name: "Resolved", is_closed: false },
          ],
          journals: journals.filter(visible),
        },
      }),
    "PUT /issues/7.json": ({ body }: Seen) => {
      onPut((body as { issue: Sent }).issue, add);
      written = true;
      return new Response(null, { status: 204 });
    },
  };
  return Object.fromEntries(
    Object.entries(routes).map(([key, route]) => [
      key,
      (request: Seen) => (written ? (afterPut[key] ?? route) : route)(request),
    ]),
  );
}

const BEFORE = () => [journal(40, OTHER, "Login fails for me too."), journal(41, ME, "Checking.")];

const puts = (seen: readonly Seen[]) => seen.filter((request) => request.method === "PUT");

describe("the journal a write with notes added", () => {
  it("is returned by issues_update, numbered among the journals the key sees, for two extra reads", async () => {
    const { client, seen } = await serve(
      redmine([journal(39, OTHER, "Private.", true), ...BEFORE()], {
        visible: (journal) => !journal.private_notes,
      }),
    );
    const result = await callOk(client, "issues_update", {
      issue_id: 7,
      notes: "Fixed in build 12.",
    });
    expect(result.structuredContent).toEqual({ ok: true, journal: { id: 50, note: 3 } });
    expect(sent(seen).toSorted()).toEqual([
      "GET /issues/7.json?include=journals",
      "GET /issues/7.json?include=journals",
      "GET /users/current.json",
      "PUT /issues/7.json",
    ]);
    expect(seen.findIndex((request) => request.method === "PUT")).toBe(1);

    const again = await callOk(client, "issues_update", {
      issue_id: 7,
      notes: "Fixed in build 12.",
    });
    expect(again.structuredContent).toEqual({ ok: true, journal: { id: 51, note: 4 } });
    expect(sent(seen).filter((line) => line.includes("users/current"))).toHaveLength(1);
  });

  it("is returned by issues_transition beside the status", async () => {
    const { client } = await serve(redmine(BEFORE()));
    const result = await callOk(client, "issues_transition", {
      issue_id: 7,
      status: "Resolved",
      notes: "Fixed in build 12.",
    });
    expect(result.structuredContent).toEqual({
      ok: true,
      status: { id: 3, name: "Resolved" },
      journal: { id: 50, note: 3 },
    });
  });

  it.each(Object.entries(TOOLS))(
    "%s finds its own journal when the same user adds other notes meanwhile",
    async (tool, args) => {
      const { client } = await serve(
        redmine(BEFORE(), {
          onPut: (body, add) => {
            add(ME, body.notes!);
            add(ME, "Another session's note.");
          },
        }),
      );
      const result = await callOk(client, tool, { ...args, notes: "Done." });
      expect(result.structuredContent).toMatchObject({ ok: true, journal: { id: 50, note: 3 } });
    },
  );

  it.each(Object.entries(TOOLS))(
    "%s finds its own journal when another user adds the same notes meanwhile",
    async (tool, args) => {
      const { client } = await serve(
        redmine(BEFORE(), {
          onPut: (body, add) => {
            add(OTHER, body.notes!);
            add(ME, body.notes!);
          },
        }),
      );
      const result = await callOk(client, tool, { ...args, notes: "Done." });
      expect(result.structuredContent).toMatchObject({ ok: true, journal: { id: 51, note: 4 } });
    },
  );

  it.each(Object.entries(TOOLS))(
    "%s returns no journal when the same user adds the same notes meanwhile",
    async (tool, args) => {
      const { client } = await serve(
        redmine(BEFORE(), {
          onPut: (body, add) => {
            add(ME, body.notes!);
            add(ME, body.notes!);
          },
        }),
      );
      const result = await callOk(client, tool, { ...args, notes: "Done." });
      expect(result.structuredContent).not.toHaveProperty("journal");
    },
  );

  it.each(Object.entries(TOOLS))(
    "%s returns no journal when the write added none, though an older one of the user's has the same notes",
    async (tool, args) => {
      // Redmine drops notes without a word for a user who may edit the issue but not add notes.
      const { client, seen } = await serve(
        redmine([...BEFORE(), journal(42, ME, "Done.")], { onPut: () => {} }),
      );
      const result = await callOk(client, tool, { ...args, notes: "Done." });
      expect(result.structuredContent).toMatchObject({ ok: true });
      expect(result.structuredContent).not.toHaveProperty("journal");
      expect(puts(seen)).toHaveLength(1);
    },
  );

  it("issues_update returns no journal for a private note the key cannot read back", async () => {
    const { client } = await serve(
      redmine(BEFORE(), { visible: (journal) => !journal.private_notes }),
    );
    const result = await callOk(client, "issues_update", {
      issue_id: 7,
      notes: "Secret.",
      private_notes: true,
    });
    expect(result.structuredContent).toEqual({ ok: true });
  });

  it.each(
    Object.entries(TOOLS).flatMap(([tool, args]) =>
      [
        ["reading the journals back", "GET /issues/7.json"],
        ["reading the key's user", "GET /users/current.json"],
      ].map(([what, route]) => ({ tool, args, what, route: route! })),
    ),
  )(
    "$tool succeeds without a journal when $what fails after the write, so the notes are not sent again",
    async ({ tool, args, route }) => {
      const failing = () => json({ errors: ["Something went wrong"] }, 500);
      const { client, seen } = await serve(redmine(BEFORE(), { afterPut: { [route]: failing } }));
      const result = await callOk(client, tool, { ...args, notes: "Fixed in build 12." });
      expect(result.structuredContent).toMatchObject({ ok: true });
      expect(result.structuredContent).not.toHaveProperty("journal");
      expect(puts(seen)).toHaveLength(1);
    },
  );

  it.each(Object.entries(TOOLS))(
    "%s still writes, without a journal, when the journals cannot be read before",
    async (tool, args) => {
      const routes = redmine(BEFORE());
      let reads = 0;
      const issue = routes["GET /issues/7.json"]!;
      routes["GET /issues/7.json"] = (request) =>
        request.url.search === "?include=journals" && reads++ === 0
          ? json({ errors: ["Something went wrong"] }, 500)
          : issue(request);
      const { client, seen } = await serve(routes);
      const result = await callOk(client, tool, { ...args, notes: "Fixed in build 12." });
      expect(result.structuredContent).not.toHaveProperty("journal");
      expect(puts(seen)).toHaveLength(1);
    },
  );

  it.each([{}, { notes: "" }, { notes: " \r\n\t" }])(
    "issues_update sends only the update for notes %j",
    async (notes) => {
      const { client, seen } = await serve(redmine(BEFORE()));
      const result = await callOk(client, "issues_update", {
        issue_id: 7,
        done_ratio: 50,
        ...notes,
      });
      expect(result.structuredContent).toEqual({ ok: true });
      expect(sent(seen)).toEqual(["PUT /issues/7.json"]);
    },
  );

  it.each(Object.entries(TOOLS))(
    "%s with notes sends nothing on a read-only server",
    async (tool, args) => {
      const { client, seen } = await serve(redmine(BEFORE()), { access: "read-only" });
      const result = await callError(client, tool, { ...args, notes: "Fixed in build 12." });
      expect(lastJson(result)).toMatchObject({ kind: "access_denied", method: "PUT" });
      expect(seen).toEqual([]);
    },
  );
});

const LOG = { token: "1.aaaa", filename: "build.log", description: "CI run 12" };
const SHOT = { token: "2.bbbbbb", filename: "screen.png", content_type: "image/png" };

const FILES = [
  {
    id: 90,
    filename: "build.log",
    filesize: 6,
    content_type: "text/plain",
    description: "CI run 12",
  },
  { id: 91, filename: "screen.png", filesize: 8, content_type: "image/png" },
];

/** A result with a file description carries the warning about text that Redmine users wrote. */
const withWarning = (result: Record<string, unknown>) =>
  (result.attachments as { description?: string }[] | undefined)?.some((file) => file.description)
    ? { ...result, warning: expect.stringContaining("written by Redmine users") }
    : result;

describe("the files a write with uploads attached", () => {
  it("issues_update returns them beside the notes' journal, as issue_context lists files, for the same reads as notes", async () => {
    const { client, seen } = await serve(redmine(BEFORE()));
    const result = await callOk(client, "issues_update", {
      issue_id: 7,
      notes: "Logs attached.",
      uploads: [LOG, SHOT],
    });
    expect(result.structuredContent).toEqual(
      withWarning({
        ok: true,
        journal: { id: 50, note: 3 },
        attachments: FILES,
      }),
    );
    expect(sent(seen)).toEqual([
      "GET /issues/7.json?include=journals",
      "PUT /issues/7.json",
      "GET /issues/7.json?include=journals%2Cattachments",
      "GET /users/current.json",
    ]);
  });

  it.each([{}, { notes: "" }, { notes: " \r\n\t" }])(
    "issues_update returns them for notes %j, without a journal",
    async (notes) => {
      const { client, seen } = await serve(redmine(BEFORE()));
      const result = await callOk(client, "issues_update", {
        issue_id: 7,
        uploads: [LOG, SHOT],
        ...notes,
      });
      expect(result.structuredContent).toEqual(withWarning({ ok: true, attachments: FILES }));
      expect(puts(seen)).toHaveLength(1);
    },
  );

  it("issues_update returns them from the public journal Redmine splits off private notes", async () => {
    const { client } = await serve(redmine(BEFORE()));
    const result = await callOk(client, "issues_update", {
      issue_id: 7,
      notes: "Secret.",
      private_notes: true,
      uploads: [LOG, SHOT],
    });
    expect(result.structuredContent).toEqual(
      withWarning({
        ok: true,
        journal: { id: 51, note: 4 },
        attachments: FILES,
      }),
    );
  });

  it("issues_update returns them when another user attaches as many files meanwhile", async () => {
    const { client } = await serve(
      redmine(BEFORE(), {
        onPut: (body, add) => {
          add(OTHER, "", false, [
            { token: "3.cc", filename: "other.txt" },
            { token: "4.dd", filename: "other2.txt" },
          ]);
          add(ME, "", false, body.uploads);
        },
      }),
    );
    const result = await callOk(client, "issues_update", { issue_id: 7, uploads: [LOG, SHOT] });
    expect(result.structuredContent).toEqual(
      withWarning({
        ok: true,
        attachments: [
          { ...FILES[0], id: 92 },
          { ...FILES[1], id: 93 },
        ],
      }),
    );
  });

  it("issues_update returns none when the same user attaches as many files without notes meanwhile", async () => {
    const { client } = await serve(
      redmine(BEFORE(), {
        onPut: (body, add) => {
          add(ME, "", false, body.uploads);
          add(ME, "", false, body.uploads);
        },
      }),
    );
    const result = await callOk(client, "issues_update", { issue_id: 7, uploads: [LOG, SHOT] });
    expect(result.structuredContent).toEqual(withWarning({ ok: true }));
  });

  it.each([
    ["a different number of files", "", [{ token: "5.ee", filename: "other.txt" }]],
    ["as many files with other notes", "Another session's note.", [LOG, SHOT]],
  ])(
    "issues_update without notes returns them when the same user attaches %s meanwhile",
    async (_, notes, uploads) => {
      const { client } = await serve(
        redmine(BEFORE(), {
          onPut: (body, add) => {
            add(ME, notes, false, uploads);
            add(ME, "", false, body.uploads);
          },
        }),
      );
      const result = await callOk(client, "issues_update", { issue_id: 7, uploads: [LOG, SHOT] });
      const first = 90 + uploads.length;
      expect(result.structuredContent).toEqual(
        withWarning({
          ok: true,
          attachments: [
            { ...FILES[0], id: first },
            { ...FILES[1], id: first + 1 },
          ],
        }),
      );
    },
  );

  it("issues_update keeps the notes' journal's files when the same user attaches as many files without notes meanwhile", async () => {
    const { client } = await serve(
      redmine(BEFORE(), {
        onPut: (body, add) => {
          add(ME, "", false, body.uploads);
          add(ME, body.notes!, false, body.uploads);
        },
      }),
    );
    const result = await callOk(client, "issues_update", {
      issue_id: 7,
      notes: "Logs attached.",
      uploads: [LOG, SHOT],
    });
    expect(result.structuredContent).toMatchObject({
      journal: { id: 51, note: 4 },
      attachments: [
        { ...FILES[0], id: 92 },
        { ...FILES[1], id: 93 },
      ],
    });
  });

  it("issues_update returns Redmine's refusal of an upload it cannot attach, after one PUT", async () => {
    // Redmine 6.1 and 7.0 refuse the whole update when one token is unknown or already attached.
    const routes = redmine(BEFORE());
    routes["PUT /issues/7.json"] = () => json({ errors: ["1 file(s) could not be saved."] }, 422);
    const { client, seen } = await serve(routes);
    const result = await callError(client, "issues_update", {
      issue_id: 7,
      notes: "Logs attached.",
      uploads: [LOG, { token: "9.dead", filename: "gone.txt" }],
    });
    expect(lastJson(result)).toMatchObject({ status: 422 });
    expect(puts(seen)).toHaveLength(1);
  });

  it("issues_update succeeds without them when the read after the write fails, so the files are not sent again", async () => {
    const failing = () => json({ errors: ["Something went wrong"] }, 500);
    const { client, seen } = await serve(
      redmine(BEFORE(), { afterPut: { "GET /issues/7.json": failing } }),
    );
    const result = await callOk(client, "issues_update", { issue_id: 7, uploads: [LOG] });
    expect(result.structuredContent).toEqual(withWarning({ ok: true }));
    expect(puts(seen)).toHaveLength(1);
  });
});
