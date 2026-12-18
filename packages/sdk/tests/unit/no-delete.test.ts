import { describe, expect, test } from "vite-plus/test";
import { catalog } from "../../src/catalog.ts";
import { createRedmine } from "../../src/index.ts";
import type { Access, RawRequest } from "../../src/index.ts";
import { BASE_URL, empty, failure, fakeFetch, json } from "./fixtures/fake-fetch.ts";

const membership = {
  id: 16,
  roles: [
    { id: 3, name: "Manager" },
    { id: 4, name: "Developer", inherited: true },
  ],
};

function client<A extends Access>(access: A, baseUrl = BASE_URL) {
  const fake = fakeFetch((request) => {
    if (request.url.pathname.endsWith("/uploads.json")) {
      return json({ upload: { id: 9, token: "9.t" } }, 201);
    }
    return request.method === "GET" ? json({ membership }) : empty();
  });
  const rm = createRedmine({ baseUrl, auth: { apiKey: "secret-key" }, fetch: fake.fetch, access });
  return { rm, requests: fake.requests };
}

type Rm = ReturnType<typeof client<"no-delete">>["rm"];

const deleting = {
  "journals.update with empty notes": (rm: Rm) => rm.journals.update({ journal_id: 1, notes: "" }),
  "journals.update with whitespace notes": (rm: Rm) =>
    rm.journals.update({ journal_id: 1, notes: " \n" }),
  "journals.update with null notes": (rm: Rm) => rm.journals.update({ journal_id: 1, notes: null }),
  "memberships.update with empty role_ids": (rm: Rm) =>
    rm.memberships.update({ membership_id: 1, role_ids: [] }),
  "issues.update with deleted_attachment_ids": (rm: Rm) =>
    rm.issues.update({ issue_id: 1, deleted_attachment_ids: [5] }),
  "wiki.update with deleted_attachment_ids": (rm: Rm) =>
    rm.wiki.update({
      project_id: "ops",
      wiki_page_title: "Runbook",
      text: "t",
      deleted_attachment_ids: [5],
    }),
};

const keeping = {
  "journals.update with notes": (rm: Rm) => rm.journals.update({ journal_id: 1, notes: "Fixed" }),
  "journals.update without notes": (rm: Rm) =>
    rm.journals.update({ journal_id: 1, private_notes: true }),
  "issues.update without deleted_attachment_ids": (rm: Rm) =>
    rm.issues.update({ issue_id: 1, notes: "n" }),
  "issues.update with empty deleted_attachment_ids": (rm: Rm) =>
    rm.issues.update({ issue_id: 1, deleted_attachment_ids: [] }),
  "wiki.update without deleted_attachment_ids": (rm: Rm) =>
    rm.wiki.update({ project_id: "ops", wiki_page_title: "Runbook", text: "t" }),
  "wiki.update with empty deleted_attachment_ids": (rm: Rm) =>
    rm.wiki.update({
      project_id: "ops",
      wiki_page_title: "Runbook",
      text: "t",
      deleted_attachment_ids: [],
    }),
};

describe("no-delete refuses updates that delete", () => {
  test.each(Object.entries(deleting))("%s", async (_name, call) => {
    const { rm, requests } = client("no-delete");
    const error = await failure(call(rm));

    expect(error.data).toMatchObject({
      kind: "access_denied",
      access: "no-delete",
      method: "PUT",
      deletes: expect.any(String),
    });
    expect(error.message).toContain("Nothing was changed");
    expect(requests).toHaveLength(0);
  });

  test.each(Object.entries(keeping))("%s is sent", async (_name, call) => {
    const { rm, requests } = client("no-delete");
    await call(rm);

    expect(requests.map((request) => request.method)).toEqual(["PUT"]);
  });

  test.each(Object.entries(deleting))("full access sends %s", async (_name, call) => {
    const { rm, requests } = client("full");
    await call(rm);

    expect(requests.map((request) => request.method)).toEqual(["PUT"]);
  });

  test("an update with files to upload is refused before the first upload", async () => {
    const { rm, requests } = client("no-delete");
    const error = await failure(
      rm.issues.update({
        issue_id: 1,
        deleted_attachment_ids: [5],
        uploads: [{ file: new Uint8Array([1]), filename: "a.bin" }],
      }),
    );

    expect(error.data).toMatchObject({ kind: "access_denied", deletes: expect.any(String) });
    expect(requests).toHaveLength(0);
  });

  test("a switched user is refused before the admin check", async () => {
    const { rm, requests } = client("no-delete");
    const error = await failure(
      rm.with({ as: "jsmith" }).memberships.update({ membership_id: 1, role_ids: [] }),
    );

    expect(error.data).toMatchObject({ kind: "access_denied", deletes: expect.any(String) });
    expect(requests).toHaveLength(0);
  });

  test("only issues and wiki pages take deleted_attachment_ids", () => {
    const taking = catalog.filter((entry) => entry.inputSchema.properties?.deleted_attachment_ids);

    expect(taking.map((entry) => entry.id)).toEqual(["updateIssue", "updateWikiPage"]);
  });
});

describe("no-delete reads rm.request as Redmine routes it", () => {
  type Raw = RawRequest<"GET" | "POST" | "PUT" | "PATCH">;
  const refused = {
    "blank notes": { method: "PUT", path: "journals/1.json", body: { journal: { notes: "" } } },
    "PATCH and .xml": {
      method: "PATCH",
      path: "journals/1.xml",
      body: { journal: { notes: null } },
    },
    "a membership without role_ids": {
      method: "PUT",
      path: "memberships/1.json",
      body: { membership: {} },
    },
    "a scalar deleted_attachment_ids": {
      method: "PUT",
      path: "issues/1.json",
      body: { issue: { deleted_attachment_ids: 5 } },
    },
    "doubled and trailing slashes": {
      method: "PUT",
      path: "projects/ops/wiki//Runbook.json/",
      body: { wiki_page: { deleted_attachment_ids: [5] } },
    },
    "an envelope field in the query": {
      method: "PUT",
      path: "issues/1.json",
      query: { "issue[deleted_attachment_ids]": [5] },
    },
  } satisfies Record<string, Raw>;
  const sent = {
    notes: { method: "PUT", path: "journals/1.json", body: { journal: { notes: "Fixed" } } },
    "another field": { method: "PUT", path: "issues/1.json", body: { issue: { subject: "s" } } },
    "another route": {
      method: "PUT",
      path: "journals/1/extra.json",
      body: { journal: { notes: "" } },
    },
    "a POST": {
      method: "POST",
      path: "issues/1.json",
      body: { issue: { deleted_attachment_ids: [5] } },
    },
  } satisfies Record<string, Raw>;

  test.each(Object.entries(refused))("refuses %s", async (_name, raw) => {
    const { rm, requests } = client("no-delete");
    const error = await failure(rm.request(raw));

    expect(error.op).toBe("request");
    expect(error.data).toMatchObject({ kind: "access_denied", deletes: expect.any(String) });
    expect(requests).toHaveLength(0);
  });

  test.each(Object.entries(sent))("sends %s", async (_name, raw) => {
    const { rm, requests } = client("no-delete");
    await rm.request(raw);

    expect(requests).toHaveLength(1);
  });

  test("routes are read relative to a base URL at the root too", async () => {
    const { rm, requests } = client("no-delete", "https://tracker.example.com");
    const error = await failure(rm.request(refused["blank notes"]));

    expect(error.data).toMatchObject({ kind: "access_denied", deletes: expect.any(String) });
    expect(requests).toHaveLength(0);
  });
});

describe("no-delete refuses a destroying _destroy in nested attributes", () => {
  type Raw = RawRequest<"GET" | "POST" | "PUT" | "PATCH">;
  const update = (checklists_attributes: unknown): Raw => ({
    method: "PUT",
    path: "issues/1.json",
    body: { issue: { checklists_attributes } },
  });
  const refused = {
    "true in an array item": update([{ id: 7, _destroy: true }]),
    "1 in an index-keyed item": update({ "0": { id: 7, _destroy: 1 } }),
    '"1" beside a kept item': update({
      "0": { id: 6, subject: "a" },
      "1": { id: 7, _destroy: "1" },
    }),
    '"true" in a one-record field': update({ id: 7, _destroy: "true" }),
    "a field nested in another": {
      method: "PUT",
      path: "projects/ops.json",
      body: {
        project: {
          boards_attributes: [{ id: 1, topics_attributes: { "0": { id: 2, _destroy: "1" } } }],
        },
      },
    },
    "a plugin route with PATCH": {
      method: "PATCH",
      path: "plugin/things/1.json",
      body: { thing: { parts_attributes: [{ id: 3, _destroy: "yes" }] } },
    },
    "a POST": {
      method: "POST",
      path: "plugin/things/1/save.json",
      body: { parts_attributes: [{ id: 3, _destroy: "1" }] },
    },
    "a query key": {
      method: "PUT",
      path: "issues/1.json",
      query: {
        "issue[checklists_attributes][0][id]": 7,
        "issue[checklists_attributes][0][_destroy]": "1",
      },
    },
    "a query value sent as an array": {
      method: "PUT",
      path: "plugin/things/1.json",
      query: { "thing[parts_attributes][0][_destroy]": ["0"] },
    },
    "a query key nested under _destroy": {
      method: "PUT",
      path: "projects/ops.json",
      query: { "project[parts_attributes][0][_destroy][x]": "0" },
    },
    "a query key after a semicolon": {
      method: "PUT",
      path: "plugin/things/1.json?a=1;thing[parts_attributes][0][_destroy]=1",
    },
  } satisfies Record<string, Raw>;
  const sent = {
    false: update([{ id: 7, _destroy: false }]),
    "0": update({ "0": { id: 7, _destroy: 0 } }),
    '"0"': update({ "0": { id: 7, _destroy: "0" } }),
    '"false"': update([{ id: 7, _destroy: "false" }]),
    null: update([{ id: 7, _destroy: null }]),
    "a blank string": update([{ id: 7, _destroy: "" }]),
    '"f"': update([{ id: 7, _destroy: "f" }]),
    '"OFF"': update({ "0": { id: 7, _destroy: "OFF" } }),
    "outside nested attributes": {
      method: "PUT",
      path: "plugin/things/1.json",
      body: { thing: { _destroy: true } },
    },
    "a query key that keeps": {
      method: "PUT",
      path: "plugin/things/1.json",
      query: { "thing[parts_attributes][0][_destroy]": "false" },
    },
    "a query key without _destroy": {
      method: "PUT",
      path: "plugin/things/1.json",
      query: { "thing[parts_attributes][0][id]": 7 },
    },
    "a GET": {
      method: "GET",
      path: "issues/1.json",
      query: { "issue[checklists_attributes][0][_destroy]": "1" },
    },
  } satisfies Record<string, Raw>;

  test.each(Object.entries(refused))("refuses %s", async (_name, raw) => {
    const { rm, requests } = client("no-delete");
    const error = await failure(rm.request(raw));

    expect(error.data).toMatchObject({
      kind: "access_denied",
      access: "no-delete",
      deletes: expect.stringMatching(/^`_destroy` in `\w+_attributes` deletes that record$/),
    });
    expect(requests).toHaveLength(0);
  });

  test("names the innermost field", async () => {
    const { rm } = client("no-delete");
    const error = await failure(rm.request(refused["a field nested in another"]));

    expect(error.data).toMatchObject({ deletes: expect.stringContaining("`topics_attributes`") });
  });

  test("names the field a query key deletes through", async () => {
    const { rm } = client("no-delete");
    const error = await failure(rm.request(refused["a query key nested under _destroy"]));

    expect(error.data).toMatchObject({ deletes: expect.stringContaining("`parts_attributes`") });
  });

  test.each(Object.entries(sent))("sends %s", async (_name, raw) => {
    const { rm, requests } = client("no-delete");
    await rm.request(raw);

    expect(requests).toHaveLength(1);
  });

  test("full access sends a destroying _destroy", async () => {
    const { rm, requests } = client("full");
    await rm.request(refused["true in an array item"]);

    expect(requests).toHaveLength(1);
  });
});

describe("no-delete reads a membership before an update that names roles", () => {
  const sent = (requests: ReturnType<typeof client>["requests"]) =>
    requests.map(({ method, url }) => `${method} ${url.pathname}`);
  const update = (role_ids: Array<unknown>) =>
    ({
      method: "PUT",
      path: "memberships/16.json",
      body: { membership: { role_ids } },
    }) as const;

  test("refuses role_ids that keep no current role, and sends only the read", async () => {
    const { rm, requests } = client("no-delete");
    const error = await failure(rm.memberships.update({ membership_id: 16, role_ids: [999_999] }));

    expect(error.data).toMatchObject({
      kind: "access_denied",
      access: "no-delete",
      method: "PUT",
      deletes: expect.stringContaining("role_ids"),
    });
    expect(sent(requests)).toEqual(["GET /redmine/memberships/16.json"]);
  });

  test.each([
    ["a role id Redmine reads another way", ["3x"]],
    ["a role id that is not a number", [true]],
  ])("refuses %s through rm.request", async (_name, role_ids) => {
    const { rm, requests } = client("no-delete");
    const error = await failure(rm.request(update(role_ids)));

    expect(error.data).toMatchObject({ kind: "access_denied", deletes: expect.any(String) });
    expect(sent(requests)).toEqual(["GET /redmine/memberships/16.json"]);
  });

  test.each([
    ["a direct role", [5, 3]],
    ["an inherited role", [4]],
    ["a role id as a string", ["3"]],
  ])("sends role_ids that keep %s", async (_name, role_ids) => {
    const { rm, requests } = client("no-delete");
    await rm.request(update(role_ids));

    expect(sent(requests)).toEqual([
      "GET /redmine/memberships/16.json",
      "PUT /redmine/memberships/16.json",
    ]);
  });

  test("reads the membership as JSON when rm.request names it as XML", async () => {
    const { rm, requests } = client("no-delete");
    const error = await failure(
      rm.request({ ...update([999_999]), method: "PATCH", path: "memberships/16.xml" }),
    );

    expect(error.data).toMatchObject({ kind: "access_denied", deletes: expect.any(String) });
    expect(sent(requests)).toEqual(["GET /redmine/memberships/16.json"]);
  });

  test("a failed read fails the call with the read's error, and the update is not sent", async () => {
    const fake = fakeFetch(() => json({ errors: [] }, 404));
    const rm = createRedmine({
      baseUrl: BASE_URL,
      auth: { apiKey: "secret-key" },
      fetch: fake.fetch,
      access: "no-delete",
    });
    const error = await failure(rm.memberships.update({ membership_id: 16, role_ids: [3] }));

    expect(error.data.kind).toBe("not_found");
    expect(error.op).toBe("getMembership");
    expect(sent(fake.requests)).toEqual(["GET /redmine/memberships/16.json"]);
  });

  test("full access sends without the read", async () => {
    const { rm, requests } = client("full");
    await rm.memberships.update({ membership_id: 16, role_ids: [999_999] });

    expect(sent(requests)).toEqual(["PUT /redmine/memberships/16.json"]);
  });
});
