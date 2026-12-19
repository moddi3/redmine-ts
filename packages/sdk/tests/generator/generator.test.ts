import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { assert, describe, expect, expectTypeOf, test } from "vite-plus/test";
import { generate } from "../../generator/generate.ts";
import { mergeSpecs } from "../../generator/merge.ts";
import { analyzeOperations } from "../../generator/operations.ts";
import { overlay } from "../../generator/overlay.ts";
import { loadSpecs, replaceSentences } from "../../generator/spec.ts";
import type { Param, Schema, SpecFile } from "../../generator/spec.ts";
import { isRedmineError } from "../../src/core/errors.ts";
import type { compileWhere, Listing } from "../../src/core/listing.ts";
import { uploadKey } from "../../src/core/op.ts";
import type { Op } from "../../src/core/op.ts";
import { CATALOG } from "../../src/generated/catalog.ts";
import { ops } from "../../src/generated/ops.ts";
import type { WikiNamespace } from "../../src/generated/resources.ts";
import type {
  CustomField,
  IdName,
  Issue,
  IssueSummary,
  User,
  WikiPage,
} from "../../src/generated/schemas.ts";
import { json, testEngine } from "../unit/fixtures/fake-fetch.ts";
import type { OpInput } from "../unit/fixtures/fake-fetch.ts";

type Operation = NonNullable<SpecFile["doc"]["paths"][string]["get"]>;

const root = resolve(import.meta.dirname, "../..");
const specs = loadSpecs(resolve(root, "../../spec/redmine-openapi"));
const generated = await generate(specs);

const issueBody = (doc: SpecFile["doc"]) =>
  doc.components.requestBodies.update_issue!.content["application/json"]!.schema!.properties!
    .issue!;

const withSpecs = (edit: (byVersion: Record<string, SpecFile["doc"]>) => void): Array<SpecFile> => {
  const copy = structuredClone(specs);
  edit(Object.fromEntries(copy.map((s) => [s.version, s.doc])));
  return copy;
};

type Where = Parameters<typeof compileWhere>[1];
describe("drift between vendored versions", () => {
  test("is one added operation, three schemas 7.0 named and five added properties", () => {
    expect(generated.report.drift).toEqual({
      addedOps: [{ id: "removeUsersFromGroup", since: "7.0" }],
      removedOps: [],
      addedSchemas: [
        { name: "custom_field_response_value_type", since: "7.0" },
        { name: "add_watcher", since: "7.0" },
        { name: "create_membership", since: "7.0" },
      ],
      addedProperties: expect.arrayContaining([
        { pointer: "#/components/schemas/custom_field/properties/is_for_all", since: "7.0" },
        {
          pointer: "#/components/schemas/custom_field/properties/default_value_mode",
          since: "7.0",
        },
        { pointer: "#/components/schemas/custom_field/properties/projects", since: "7.0" },
        { pointer: "#/components/schemas/wiki_page.summary/properties/project", since: "7.0" },
        { pointer: "#/components/schemas/wiki_page/properties/project", since: "7.0" },
      ]),
      addedValues: expect.any(Array),
      conflicts: [],
      resolved: Object.entries(overlay.resolved).map(([pointer, reason]) => ({ pointer, reason })),
    });
    expect(generated.report.drift.addedProperties).toHaveLength(5);
  });

  test("names the 7.0 spec gives operation bodies and webhook payloads export no type", () => {
    const exported = [
      ...generated.files["src/generated/schemas.ts"]!.matchAll(
        /^export (?:interface|type) (\w+)/gm,
      ),
    ].map((m) => m[1]);
    expect(exported.filter((name) => /(?:Request|Response)$|^Webhook/.test(name!))).toEqual([]);
  });

  test("a schema new to 7.0 dates from the first version that can send it", async () => {
    const docBefore = (files: Record<string, string>, type: string) => {
      const text = files["src/generated/schemas.ts"]!;
      const head = text.slice(0, text.indexOf(`export interface ${type} `));
      return head.slice(head.lastIndexOf("\n\n"));
    };
    expect(docBefore(generated.files, "IssueChild")).not.toContain("@since");

    const badged = withSpecs((v) => {
      v["7.0"]!.components.schemas.issue_badge = {
        type: "object",
        properties: { label: { type: "string" } },
      };
      v["7.0"]!.components.schemas.issue!.properties!.badge = {
        $ref: "#/components/schemas/issue_badge",
      };
    });
    expect(docBefore((await generate(badged)).files, "IssueBadge")).toContain("@since 7.0");
  });

  test("a changed property type fails generation until the overlay resolves it", async () => {
    const changed = withSpecs((v) => {
      v["6.1"]!.components.schemas.issue!.properties!.done_ratio = { type: "string" };
    });
    const pointer = "#/components/schemas/issue/properties/done_ratio";
    await expect(generate(changed)).rejects.toThrow(pointer);
    const resolved = await generate(changed, {
      ...overlay,
      resolved: { ...overlay.resolved, [pointer]: "6.1 sent strings" },
    });
    expect(resolved.report.drift.resolved).toContainEqual({ pointer, reason: "6.1 sent strings" });
  });

  test("a removed property fails generation", async () => {
    const removed = withSpecs((v) => {
      v["6.1"]!.components.schemas.issue!.properties!.legacy_flag = { type: "boolean" };
    });
    await expect(generate(removed)).rejects.toThrow(
      "#/components/schemas/issue/properties/legacy_flag",
    );
  });

  test("an enum value a later spec adds is an addition whose description names the version it needs", () => {
    const user = (path: string, method: string) =>
      `#/paths/${path}/${method}/requestBody/content/application~1json/schema/properties/user/properties/mail_notification`;
    expect(generated.report.drift.addedValues).toEqual([
      {
        pointer: "#/components/schemas/pref/properties/auto_watch_on/items",
        value: "issue_assigned_to_me",
        since: "7.0",
      },
      { pointer: user("~1users.json", "post"), value: "only_my_watches", since: "7.0" },
      {
        pointer: user("~1users~1{user_id}.json", "put"),
        value: "only_my_watches",
        since: "7.0",
      },
      {
        pointer: user("~1users~1{user_id}.json", "patch"),
        value: "only_my_watches",
        since: "7.0",
      },
      { pointer: user("~1my~1account.json", "put"), value: "only_my_watches", since: "7.0" },
    ]);
    const note = "`only_my_watches` needs Redmine 7.0 or newer.";
    for (const id of ["createUser", "updateUser", "updateMyAccount"]) {
      const field = CATALOG.find((e) => e.id === id)!.inputSchema.properties!.mail_notification!;
      expect(field.description, id).toContain(note);
    }
    expect(generated.files["src/generated/schemas.ts"]).toMatch(
      /`issue_assigned_to_me` needs Redmine 7\.0 or newer\.\n {3}\*\/\n {2}auto_watch_on\?/,
    );
  });

  test("an enum value removed by a later spec fails generation", async () => {
    const removed = withSpecs((v) => {
      const pref = v["6.1"]!.components.schemas.pref!.properties!.auto_watch_on!.items!;
      pref.enum = [...pref.enum!, "issue_retired"];
    });
    await expect(generate(removed)).rejects.toThrow(
      '#/components/schemas/pref/properties/auto_watch_on/items: enum value "issue_retired" removed after 6.1',
    );
  });

  test("a shape that moved into a component passes only while the component holds the same shape", async () => {
    const pointer =
      "#/paths/~1issues~1{issue_id}~1watchers.json/post/requestBody/content/application~1json/schema";
    expect(generated.report.drift.resolved.map((r) => r.pointer)).not.toContain(pointer);
    const widened = withSpecs((v) => {
      v["7.0"]!.components.schemas.add_watcher!.properties!.user_id = { type: "string" };
    });
    await expect(generate(widened)).rejects.toThrow(
      `${pointer}: 6.1 an inline schema holds another shape than add_watcher`,
    );
  });

  test.each<[string, (watcher: Schema) => void]>([
    ["a field turns nullable", (w) => (w.properties!.user_id!.nullable = true)],
    ["a field turns required", (w) => (w.required = ["user_id"])],
    ["a field gains an enum", (w) => (w.properties!.user_id!.enum = [1])],
    ["extra keys are refused", (w) => (w.additionalProperties = false)],
    [
      "an array's items change type",
      (w) => (w.properties!.watcher!.properties!.user_ids!.items = { type: "string" }),
    ],
  ])("a moved shape whose component changes fails generation when %s", async (_, edit) => {
    const pointer =
      "#/paths/~1issues~1{issue_id}~1watchers.json/post/requestBody/content/application~1json/schema";
    const changed = withSpecs((v) => edit(v["7.0"]!.components.schemas.add_watcher!));
    await expect(generate(changed)).rejects.toThrow(
      `${pointer}: 6.1 an inline schema holds another shape than add_watcher`,
    );
  });

  test("an enum value that a middle spec drops and the latest brings back fails generation", async () => {
    const three = structuredClone(specs);
    three.push({ ...structuredClone(three.at(-1)!), version: "7.1" });
    const items = (i: number) =>
      three[i]!.doc.components.schemas.pref!.properties!.auto_watch_on!.items!;
    items(1).enum = items(1).enum!.filter((v) => v !== "issue_contributed_to");
    await expect(generate(three)).rejects.toThrow(
      '#/components/schemas/pref/properties/auto_watch_on/items: enum value "issue_contributed_to" disappears and comes back',
    );
  });

  test("an overlay resolution that matches no conflict fails generation", async () => {
    await expect(
      generate(specs, { ...overlay, resolved: { "#/components/schemas/issue": "stale" } }),
    ).rejects.toThrow("not a conflict");
  });
});

test("committed output matches the generator", () => {
  for (const [path, code] of Object.entries(generated.files)) {
    expect(readFileSync(resolve(root, path), "utf8"), path).toBe(code);
  }
});

describe("canonical inputs", () => {
  test("a body field named like a path param fails generation with the operation id", async () => {
    const colliding = withSpecs((v) => {
      const body = issueBody(v["7.0"]!);
      body.properties!.issue_id = { type: "integer" };
    });
    await expect(generate(colliding)).rejects.toThrow(
      'updateIssue: input key collision on "issue_id"',
    );
  });

  test("two operations on one namespace verb fail generation", async () => {
    const { getCurrentUser: _, ...verbs } = overlay.verbs;
    await expect(generate(specs, { ...overlay, verbs })).rejects.toThrow("users.get");
  });

  test("hiding a scoped variant requires the sibling to take the scope", async () => {
    const { getSearchByProject: _, ...verbs } = overlay.verbs;
    await expect(
      generate(specs, {
        ...overlay,
        verbs,
        scopedDuplicates: {
          ...overlay.scopedDuplicates,
          getSearchByProject: { sibling: "getSearch", key: "project_id" },
        },
      }),
    ).rejects.toThrow('getSearch takes no "project_id"');
  });
});

describe("journal proof", () => {
  test("types expect on the issue update and keeps it out of the catalog's inputSchema", () => {
    expect(ops.updateIssue.journalProof).toBe("expect");
    expect(generated.files["src/generated/inputs.ts"]).toMatch(
      /expect\?: JournalProof;\n}\n\nexport interface DeleteIssueInput/,
    );
    const entry = CATALOG.find((e) => e.id === "updateIssue");
    expect(entry?.inputSchema.properties).not.toHaveProperty("expect");
    expect(
      Object.values(ops)
        .filter((op) => "journalProof" in op)
        .map((op) => op.id),
    ).toEqual(["updateIssue"]);
  });

  test("overlay.journalProof must name a visible update addressed by issue_id alone", async () => {
    const proof = (ids: Array<string>) =>
      generate(specs, { ...overlay, journalProof: { key: "expect", ops: ids } });
    await expect(proof(["getIssue"])).rejects.toThrow("getIssue is no visible update");
    await expect(proof(["updateIssueViaPatch"])).rejects.toThrow(
      "updateIssueViaPatch is no visible update",
    );
    await expect(proof(["updateJournal"])).rejects.toThrow("not addressed by issue_id alone");
    await expect(
      generate(specs, { ...overlay, journalProof: { key: "notes", ops: ["updateIssue"] } }),
    ).rejects.toThrow("updateIssue already takes notes");
  });
});

describe("operation descriptors", () => {
  test("overlay.descriptions replaces a description only while the spec says what it replaces", async () => {
    const journal = CATALOG.find((entry) => entry.id === "updateJournal");
    expect(journal?.description).toBe(overlay.descriptions.updateJournal?.text);

    const changed = withSpecs((v) => {
      v["7.0"]!.paths["/journals/{journal_id}.json"]!.put!.description = "Fixed upstream.";
    });
    await expect(generate(changed)).rejects.toThrow(
      "updateJournal: the spec's description is not what overlay.descriptions replaces",
    );
    const descriptions = { updateJurnal: overlay.descriptions.updateJournal! };
    await expect(generate(specs, { ...overlay, descriptions })).rejects.toThrow(
      "overlay.descriptions names unknown operation updateJurnal",
    );
  });

  test("overlay.sentences replaces a sentence only while the spec's description holds it once", async () => {
    const text = Object.values(generated.files).join("\n");
    for (const { replaces, text: replacement } of Object.values(overlay.sentences)) {
      expect(text).not.toContain(replaces);
      expect(text).toContain(replacement);
    }
    const journals = "#/components/schemas/issue/properties/journals";
    const changed = withSpecs((v) => {
      v["7.0"]!.components.schemas.issue!.properties!.journals!.description = "Fixed upstream.";
    });
    await expect(generate(changed)).rejects.toThrow(
      `overlay.sentences: the description at ${journals} does not hold what it replaces once`,
    );
    const twice = withSpecs((v) => {
      const issue = v["7.0"]!.components.schemas.issue!.properties!.journals!;
      issue.description += ` ${overlay.sentences[journals]!.replaces}`;
    });
    await expect(generate(twice)).rejects.toThrow(
      `overlay.sentences: the description at ${journals} does not hold what it replaces once`,
    );
    const q = "#/paths/~1search.json/get/parameters/q";
    const changedParam = withSpecs((v) => {
      const param = v["7.0"]!.paths["/search.json"]!.get!.parameters!.find(
        (p): p is Param => "name" in p && p.name === "q",
      )!;
      param.description = "Fixed upstream.";
    });
    await expect(generate(changedParam)).rejects.toThrow(
      `overlay.sentences: the description at ${q} does not hold what it replaces once`,
    );
    const misspelled = "#/components/schemas/isue/properties/journals";
    await expect(
      generate(specs, {
        ...overlay,
        sentences: { ...overlay.sentences, [misspelled]: overlay.sentences[journals]! },
      }),
    ).rejects.toThrow(`overlay.sentences: ${misspelled} has no description`);
  });

  test("an include is a list the client joins with commas, so its description does not say comma-separated", async () => {
    const field = CATALOG.find((e) => e.id === "getIssue")!.inputSchema.properties!.include!;
    expect(field.description).toMatch(/^List of associated data to include/);
    const changed = withSpecs((v) => {
      const param = v["7.0"]!.paths["/issues/{issue_id}.json"]!.get!.parameters!.find(
        (p): p is Param => "name" in p && p.name === "include",
      )!;
      param.description = "Associated data, separated by commas.";
    });
    await expect(generate(changed)).rejects.toThrow(
      'getIssue: include no longer starts "Comma-separated list of "',
    );
  });

  test("stability comes from overlay.stableTags, which must name real tags", async () => {
    expect(ops.getIssues.stability).toBe("stable");
    expect(ops.getVersionsByProject.stability).toBe("alpha");
    await expect(generate(specs, { ...overlay, stableTags: ["Isues"] })).rejects.toThrow(
      "overlay.stableTags names unknown tag Isues",
    );
  });

  test("removeUsersFromGroup sends user_ids[] as repeated query params and no body", () => {
    expect(ops.removeUsersFromGroup).toMatchObject({
      method: "DELETE",
      path: "groups/{group_id}/users.json",
      query: { user_ids: "brackets" },
      body: null,
      since: "7.0",
      safety: "idempotent",
    });
  });

  test("single scalar bodies have no envelope", () => {
    for (const [op, keys] of [
      [ops.addUserToGroup, ["user_id", "user_ids"]],
      [ops.addRelatedIssue, ["issue_id"]],
    ] as const) {
      expect(op.body, op.id).toEqual({ kind: "json", envelope: null, siblings: keys });
    }
  });

  test("a watcher body sends the watcher envelope, which Redmine reads before a top-level user_id", () => {
    expect(ops.addWatcher.body).toEqual({ kind: "json", envelope: "watcher", siblings: [] });
    expect(ops.addWatchers.body).toEqual({
      kind: "json",
      envelope: "watcher",
      siblings: ["object_type", "object_id"],
    });
  });

  test("a required referenced object is the envelope when the body has no inline one", () => {
    expect(ops.createMembership.body).toEqual({
      kind: "json",
      envelope: "membership",
      siblings: [],
    });
  });

  test("an alias hides behind its sibling and must take the same input", async () => {
    expect(generated.report.hidden).toContainEqual({
      id: "updateIssueViaPatch",
      reason: "alias of updateIssue",
    });
    await expect(
      generate(specs, {
        ...overlay,
        aliases: { ...overlay.aliases, updateIssueViaPatch: "updateProject" },
      }),
    ).rejects.toThrow("overlay.aliases.updateIssueViaPatch: its input differs from updateProject");
  });

  test("an alias must match its target in requiredness and versions, and not point at a hidden operation", async () => {
    const required = withSpecs((v) => {
      for (const doc of Object.values(v)) {
        const issue = { ...issueBody(doc), required: ["subject"] };
        doc.paths["/issues/{issue_id}.json"]!.patch!.requestBody = {
          content: { "application/json": { schema: { type: "object", properties: { issue } } } },
        };
      }
    });
    await expect(generate(required)).rejects.toThrow(
      "overlay.aliases.updateIssueViaPatch: its input differs from updateIssue",
    );

    const later = withSpecs((v) => {
      delete v["6.1"]!.paths["/issues/{issue_id}.json"]!.patch;
    });
    await expect(generate(later)).rejects.toThrow(
      "overlay.aliases.updateIssueViaPatch: its versions differs from updateIssue",
    );

    await expect(
      generate(specs, {
        ...overlay,
        aliases: { ...overlay.aliases, updateIssueViaPatch: "downloadAttachmentById" },
      }),
    ).rejects.toThrow(
      "overlay.aliases.updateIssueViaPatch: downloadAttachmentById is hidden too (covered by the extra that replaces downloadAttachmentFile)",
    );
  });

  test("an operation covered by an extra names an operation an extra replaces", async () => {
    await expect(
      generate(specs, {
        ...overlay,
        coveredByExtras: { downloadAttachmentById: "updateIssue" },
      }),
    ).rejects.toThrow(
      "overlay.coveredByExtras.downloadAttachmentById: no extra replaces updateIssue",
    );
  });

  const aliasCopy = (path: string, target: string, edit: (op: Operation) => void) => {
    const copied = withSpecs((v) => {
      for (const doc of Object.values(v)) {
        const { parameters, get } = structuredClone(doc.paths[path]!);
        get!.operationId = `${target}Copy`;
        edit(get!);
        doc.paths[path.replace(".json", "/copy.json")] = { parameters, get };
      }
    });
    const plain = overlay.plainParams[target];
    return generate(copied, {
      ...overlay,
      aliases: { ...overlay.aliases, [`${target}Copy`]: target },
      plainParams: { ...overlay.plainParams, ...(plain ? { [`${target}Copy`]: plain } : {}) },
      filterSyntax: overlay.filterSyntax.map((g) =>
        g.ops.includes(target) ? { ...g, ops: [...g.ops, `${target}Copy`] } : g,
      ),
    });
  };
  const param = (op: Operation, name: string) =>
    op.parameters!.find((p): p is Param => "name" in p && p.name === name)!;

  test("an alias that differs from its target only in custom-field filters fails generation", async () => {
    const withoutCustomFields = (op: Operation) => {
      op.parameters = op.parameters!.filter(
        (p) => !("$ref" in p && p.$ref === "#/components/parameters/custom_filters"),
      );
    };
    await expect(aliasCopy("/users.json", "getUsers", withoutCustomFields)).rejects.toThrow(
      "overlay.aliases.getUsersCopy: its filters differs from getUsers",
    );
  });

  test("an alias that is an exact copy of its target passes", async () => {
    expect((await aliasCopy("/users.json", "getUsers", () => {})).report.hidden).toContainEqual({
      id: "getUsersCopy",
      reason: "alias of getUsers",
    });
  });

  test.each<[string, string, string, (op: Operation) => void]>([
    [
      "filters",
      "/users.json",
      "getUsers",
      (op) => {
        const status = param(op, "status");
        status.description = status.description!.replace(", `!*` (none)", "");
      },
    ],
    [
      "includes",
      "/issues/{issue_id}.json",
      "getIssue",
      (op) => (param(op, "include").schema.items!.enum = ["children"]),
    ],
    [
      "response",
      "/issues/{issue_id}.json",
      "getIssue",
      (op) => {
        const body = op.responses["200"]!;
        assert("content" in body);
        const schema = body.content!["application/json"]!.schema!;
        schema.properties = { ticket: schema.properties!.issue! };
        schema.required = ["ticket"];
      },
    ],
  ])(
    "an alias that differs from its target in %s fails generation",
    async (what, path, target, edit) => {
      await expect(aliasCopy(path, target, edit)).rejects.toThrow(
        `overlay.aliases.${target}Copy: its ${what} differs from ${target}`,
      );
    },
  );

  test("user bodies carry send_information and pref beside the envelope", () => {
    expect(ops.createUser.body).toEqual({
      kind: "json",
      envelope: "user",
      siblings: ["send_information", "pref"],
    });
    expect(ops.updateUser.body).toMatchObject({
      envelope: "user",
      siblings: ["send_information", "pref"],
    });
    expect(ops.updateMyAccount.body).toMatchObject({ envelope: "user", siblings: ["pref"] });
  });

  test("getIssue accepts every include the spec lists", () => {
    expect(ops.getIssue.includes).toEqual([
      "children",
      "attachments",
      "relations",
      "changesets",
      "journals",
      "watchers",
      "allowed_statuses",
    ]);
    expect(ops.getIssue.query).toEqual({ include: "csv" });
    expect(generated.report.includeMisses).toEqual([]);
  });

  test("issue lists take documented filters, custom fields and keyset walks", () => {
    expect(ops.getIssues.response).toEqual({
      kind: "list",
      items: "issues",
      paged: true,
      keyset: { param: "issue_id" },
    });
    expect(ops.getIssues.customFieldFilters).toBe(true);
    expect(ops.getIssues.filters.status_id).toEqual({
      ops: ["o", "=", "!", "c", "*", "ev", "!ev", "cf"],
      words: { open: "o", closed: "c", any: "*" },
    });
    expect(ops.getIssues.filters.assigned_to_id?.ops).toEqual([
      "=",
      "!",
      "*",
      "!*",
      "ev",
      "!ev",
      "cf",
    ]);
    expect(Object.keys(ops.getIssues.query)).not.toContain("offset");
  });

  test("a filter whose spec gives no value, or an id filter with an unexplained contains, fails generation", async () => {
    const { "author.group": _, ...filterValues } = overlay.filterValues;
    await expect(generate(specs, { ...overlay, filterValues })).rejects.toThrow(
      "filter author.group: the spec gives no value",
    );
    await expect(
      generate(specs, { ...overlay, filterValues: { ...overlay.filterValues, tracker_id: "id" } }),
    ).rejects.toThrow("filter tracker_id: overlay.filterValues names it");
    const { parent_id: __, ...subtrees } = overlay.subtrees;
    await expect(generate(specs, { ...overlay, subtrees })).rejects.toThrow(
      "filter parent_id: contains takes an id here",
    );
  });

  test("filter descriptions use the where grammar, and only raw keeps the spec's syntax", () => {
    const issues = CATALOG.find((entry) => entry.id === "getIssues")!.inputSchema.properties!
      .where!;
    const status = issues.properties!.status_id!;
    expect(status.description).toBe(
      'Filter by issue status.\nValue: id, `open`, `closed`, `any` alone.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
    );
    const raw = status.anyOf!.find((form) => form.required?.includes("raw"))!;
    expect(raw.description).toContain("Examples: `o`, `1|2`, `c`, `!3`");
    for (const filter of Object.values(issues.properties!)) {
      expect(filter.description).not.toMatch(/Operators:|Examples:|Format:/);
    }
    expect(generated.files["src/generated/inputs.ts"]).toContain(
      "   * Value: id, `open`, `closed`, `any` alone.\n",
    );
  });

  test("comma lists are exactly the filters the overlay names, on every operation of the query", () => {
    const joined = Object.values(ops).flatMap((op) =>
      Object.entries(op.filters)
        .filter(([, spec]) => "join" in spec)
        .map(([name, spec]) => `${op.id}.${name}=${spec.join}`),
    );
    const issueFilters = [
      "issue_id",
      "parent_id",
      "child_id",
      "done_ratio",
      "relates",
      "duplicates",
      "duplicated",
      "blocks",
      "blocked",
      "precedes",
      "follows",
      "copied_to",
      "copied_from",
    ];
    expect(joined.toSorted()).toEqual(
      [
        ...["getIssues", "getIssuesByProject"].flatMap((id) =>
          issueFilters.map((f) => `${id}.${f}=,`),
        ),
        "getTimeEntries.issue.parent_id=,",
        "getTimeEntriesByProject.issue.parent_id=,",
      ].toSorted(),
    );
    expect(ops.getProjects.filters.parent_id).not.toHaveProperty("join");
    expect(ops.getTimeEntries.filters.issue_id).not.toHaveProperty("join");
    expect(ops.getIssues.filters.assigned_to_id).not.toHaveProperty("join");
  });

  test("only updateIssue clears a field by sending an empty string for null", () => {
    const clearing = Object.values(ops).filter((op) => op.body?.kind === "json" && op.body.clear);
    expect(clearing.map((op) => op.id)).toEqual(["updateIssue"]);
    expect(ops.updateIssue.body).toEqual({
      kind: "json",
      envelope: "issue",
      siblings: [],
      clear: ["assigned_to_id"],
      uploads: "uploads",
    });
  });

  test("a field cleared as empty says null clears it, whatever the spec says of null", async () => {
    const description = (o: typeof overlay, files: Array<SpecFile> = specs) =>
      analyzeOperations(mergeSpecs(files, o.resolved), o)
        .ops.find((op) => op.descriptor.id === "updateIssue")!
        .fields.find((f) => f.key === "category_id")!.description;
    const clears = { ...overlay, clearAsEmpty: { updateIssue: ["assigned_to_id", "category_id"] } };
    const ignored = withSpecs((v) => {
      for (const doc of Object.values(v)) {
        issueBody(doc).properties!.category_id!.description =
          "Category ID. The value `null` leaves the category unchanged.";
      }
    });
    expect(description(overlay, ignored)).toContain("leaves the category unchanged");
    expect(description(clears, ignored)).toBe(
      'Category ID. Send `null` or `""` to clear it. The client sends `""` in place of `null`.',
    );
    const assignee = CATALOG.find((e) => e.id === "updateIssue")!.inputSchema.properties!
      .assigned_to_id!.description;
    expect(assignee).toContain(
      'Send `null` or `""` to clear it. The client sends `""` in place of `null`.',
    );
    expect(assignee).not.toContain("unchanged");
  });

  test("the overlay refuses a clear field that is not nullable and a comma list without =", async () => {
    const bad = { ...overlay, clearAsEmpty: { updateIssue: ["subject"] } };
    await expect(generate(specs, bad)).rejects.toThrow(/updateIssue: subject is not a nullable/);
    const worse = { ...overlay, commaLists: [{ ops: ["getIssues"], filters: ["subject"] }] };
    await expect(generate(specs, worse)).rejects.toThrow(/no filter subject documents =/);
  });

  describe("inline uploads", () => {
    test("mark every body that references the uploads component, and nothing else", () => {
      const marked = Object.values(ops).flatMap((op) => {
        const key = uploadKey(op);
        return key === undefined ? [] : [`${op.id}.${key}`];
      });
      const nine = [
        "createIssue",
        "createIssueUnderProject",
        "updateIssue",
        "updateIssueViaPatch",
        "createNews",
        "updateNews",
        "updateNewsViaPatch",
        "updateWikiPage",
        "updateWikiPageViaPatch",
      ];
      expect(marked.toSorted()).toEqual(nine.map((id) => `${id}.uploads`).toSorted());
      expect(generated.report.inlineUploads.toSorted()).toEqual(nine.toSorted());
      expect(uploadKey(ops.createFile)).toBeUndefined();
    });

    test("an overlay naming a missing component fails generation", async () => {
      await expect(generate(specs, { ...overlay, inlineUploads: "nope" })).rejects.toThrow(
        "overlay.inlineUploads: nope is not an array of objects with a string token",
      );
    });

    test("a component without a string token fails generation", async () => {
      const tokenless = withSpecs((v) => {
        for (const doc of Object.values(v)) {
          delete doc.components.schemas.uploads!.items!.properties!.token;
        }
      });
      await expect(generate(tokenless)).rejects.toThrow(
        "not an array of objects with a string token",
      );
    });

    test("a top-level uploads field that stops referencing the component fails generation", async () => {
      const inline = withSpecs((v) => {
        for (const doc of Object.values(v)) {
          issueBody(doc).properties!.uploads = {
            type: "array",
            items: { type: "object", properties: { token: { type: "string" } } },
          };
        }
      });
      await expect(generate(inline)).rejects.toThrow(
        "updateIssue: body field uploads does not reference uploads",
      );
    });

    test("the component below the top of the body fails generation", async () => {
      const nested = withSpecs((v) => {
        for (const doc of Object.values(v)) {
          const body = issueBody(doc).properties!;
          body.attachments = {
            type: "object",
            properties: { list: { $ref: "#/components/schemas/uploads" } },
          };
          delete body.uploads;
        }
      });
      await expect(generate(nested)).rejects.toThrow(
        "updateIssue: uploads is referenced below the top of the body",
      );
    });
  });

  test("overlay.filterSyntax keeps a filter whose spec lost its Operators line", async () => {
    expect(ops.getIssues.filters.relates?.ops).toEqual([
      "=",
      "!",
      "=p",
      "=!p",
      "!p",
      "*o",
      "!o",
      "*",
      "!*",
    ]);
    expect(ops.getIssues.filters.project_id?.ops).toEqual(["=", "!"]);
    expect(ops.getTimeEntries.filters["issue.parent_id"]?.ops).toEqual(["=", "~", "*", "!*"]);
    expect(ops.getNewsList.query).toMatchObject({ project_id: "scalar" });

    const listed = withSpecs((v) => {
      for (const doc of Object.values(v)) {
        const param = doc.paths["/issues.json"]!.get!.parameters!.find(
          (p): p is Param => "name" in p && p.name === "project_id",
        )!;
        param.description = "Filter by project.\nOperators: `=`, `!`";
      }
    });
    await expect(generate(listed)).rejects.toThrow(
      "overlay.filterSyntax: getIssues project_id is no filter without its own Operators line",
    );
  });

  test("a query parameter that names operators in prose is a filter or a named plain parameter", async () => {
    expect(ops.getUsers.filters.is_member_of_group?.ops).toEqual(["=", "!", "*", "!*"]);
    expect(ops.getUsers.query).not.toHaveProperty("is_member_of_group");
    expect(ops.getUsers.query).toMatchObject({ name: "scalar", group_id: "scalar" });

    const filterSyntax = overlay.filterSyntax.filter((g) => !("is_member_of_group" in g.filters));
    await expect(generate(specs, { ...overlay, filterSyntax })).rejects.toThrow(
      "getUsers: query parameter is_member_of_group names operators without an Operators line",
    );
    const prose = withSpecs((v) => {
      const param = v["7.0"]!.paths["/projects.json"]!.get!.parameters!.find(
        (p): p is Param => "name" in p && p.name === "sort",
      )!;
      param.description += " Prefix a field with `!` to exclude it.";
    });
    await expect(generate(prose)).rejects.toThrow(
      "getProjects: query parameter sort names operators without an Operators line",
    );
    const words = withSpecs((v) => {
      const param = v["7.0"]!.paths["/projects.json"]!.get!.parameters!.find(
        (p): p is Param => "name" in p && p.name === "sort",
      )!;
      param.description += " The not operator reverses a field.";
    });
    await expect(generate(words)).rejects.toThrow(
      "getProjects: query parameter sort names operators without an Operators line",
    );
    await expect(
      generate(specs, {
        ...overlay,
        plainParams: { getUsers: { ...overlay.plainParams.getUsers, status: "stale" } },
      }),
    ).rejects.toThrow(
      "overlay.plainParams: getUsers status is no query parameter naming operators",
    );
  });

  test("a shadowed sibling must be a top-level field and a field of the envelope", async () => {
    await expect(
      generate(specs, {
        ...overlay,
        shadowedSiblings: { ...overlay.shadowedSiblings, addUserToGroup: ["user_id"] },
      }),
    ).rejects.toThrow("addUserToGroup: overlay.shadowedSiblings: the envelope has no user_id");
    await expect(
      generate(specs, { ...overlay, shadowedSiblings: { updateIssue: ["subject"] } }),
    ).rejects.toThrow("updateIssue: overlay.shadowedSiblings: the body has no top-level subject");
    for (const id of ["getIssue", "uploadAttachmentFile"]) {
      await expect(
        generate(specs, {
          ...overlay,
          shadowedSiblings: { ...overlay.shadowedSiblings, [id]: ["user_id"] },
        }),
      ).rejects.toThrow(`overlay.shadowedSiblings.${id}: the operation has no JSON request body`);
    }
    const unshadowed = withSpecs((v) => {
      delete v["7.0"]!.components.schemas.add_watcher!.properties!.user_id;
      const inline = v["6.1"]!.paths["/issues/{issue_id}/watchers.json"]!.post!.requestBody!;
      assert("content" in inline);
      delete inline.content["application/json"]!.schema!.properties!.user_id;
    });
    await expect(generate(unshadowed)).rejects.toThrow(
      "addWatcher: overlay.shadowedSiblings: the body has no top-level user_id",
    );
  });

  test("an operation's own parameter overrides a path-item parameter of the same name", async () => {
    const shared = withSpecs((v) => {
      for (const doc of Object.values(v)) {
        doc.paths["/issues/{issue_id}.json"]!.parameters!.push({
          name: "include",
          in: "query",
          description: "Comma-separated list of shared data.",
          schema: { type: "array", items: { type: "string", enum: ["children"] } },
        });
      }
    });
    const { ops: analyzed } = analyzeOperations(mergeSpecs(shared, overlay.resolved), overlay);
    const byId = (id: string) => analyzed.find((o) => o.descriptor.id === id)!;
    expect(byId("getIssue").descriptor.includes).toEqual(ops.getIssue.includes);
    expect(byId("deleteIssue").descriptor.includes).toEqual(["children"]);
  });

  test("a described reference written as allOf of one $ref is that reference", () => {
    expectTypeOf<User["auth_source"]>().toEqualTypeOf<IdName | undefined>();
  });

  test("every query_id note says what the client sends and refuses beside a saved query", async () => {
    const merged = mergeSpecs(replaceSentences(specs, overlay.sentences), overlay.resolved);
    const notes = analyzeOperations(merged, overlay).ops.flatMap((m) => {
      const field = m.fields.find((f) => f.key === "query_id");
      return field ? [[m.descriptor.id, field.description ?? ""] as const] : [];
    });
    expect(notes.map(([id]) => id).sort()).toEqual(
      Object.values(ops)
        .filter((o) => "query_id" in o.query)
        .map((o) => o.id)
        .sort(),
    );
    let refusing = 0;
    const isList = (op: Op): op is Op<string, unknown, Listing<unknown>> =>
      op.response.kind === "list";
    for (const [id, description] of notes) {
      const op: Op = Object.values(ops).find((o) => o.id === id)!;
      assert(isList(op));
      const note = /Next to it, ([^;.]*)/.exec(description)?.[1] ?? "";
      const send = async (where: Where, extra: OpInput = {}) => {
        const items = op.response.kind === "list" ? op.response.items : "";
        const { list, requests } = testEngine(() => json({ [items]: [], total_count: 0 }));
        const path = op.pathParams.includes("project_id") ? { project_id: 1 } : {};
        const error = await list(op, { ...path, ...extra, query_id: 7, where })
          .page()
          .then(
            () => undefined,
            (pageError: unknown) =>
              isRedmineError(pageError) ? pageError.kind : String(pageError),
          );
        return { error, sent: requests.map((r) => r.url) };
      };
      const sent = async (where: Where, extra?: OpInput) => {
        const { error, sent: urls } = await send(where, extra);
        expect(error, `${id} ${JSON.stringify(where)}`).toBeUndefined();
        expect(urls, id).toHaveLength(1);
        return urls[0]!;
      };
      const refused = async (where: Where, extra?: OpInput) =>
        expect(await send(where, extra), `${id} ${JSON.stringify({ where, ...extra })}`).toEqual({
          error: "invalid_input",
          sent: [],
        });

      const projectFilter = note.startsWith("`where` may hold only a `project_id` of one project");
      expect(projectFilter || note.startsWith("`where` must be empty"), `${id}: ${note}`).toBe(
        true,
      );
      expect(await sent({}), id).toBeDefined();
      const other = Object.keys(op.filters).find(
        (k) => k !== "project_id" && !op.filters[k]!.scoped,
      )!;
      await refused({ [other]: { raw: "1" } });
      if (projectFilter) {
        expect((await sent({ project_id: 1 })).searchParams.get("project_id"), id).toBe("1");
        await refused({ project_id: [1, 2] });
      } else {
        await refused({ project_id: 1 });
      }
      expect(note.includes("the saved query runs inside `project_id`"), id).toBe(
        op.pathParams.includes("project_id"),
      );
      const ignored = [
        ...(/the client refuses (.*), which Redmine ignores$/.exec(note)?.[1] ?? "").matchAll(
          /`(\w+)`/g,
        ),
      ].flatMap(([, name]) => name ?? []);
      expect(ignored, id).toEqual(op.queryIdIgnores ?? []);
      for (const name of ignored) {
        expect(op.query, `${id} ${name}`).toHaveProperty(name);
        await refused({}, { [name]: "2099-01-01" });
      }
      refusing += ignored.length;
    }
    expect(refusing, "operations that refuse an input beside query_id").toBeGreaterThan(0);

    const fixed = withSpecs((v) => {
      v["7.0"]!.components.parameters.query_id!.description = "ID of a saved query.";
    });
    await expect(generate(fixed)).rejects.toThrow(
      "getIssues: the spec's query_id description is not what overlay.queryIdOpening replaces",
    );
    const queryIdIgnores = [{ ops: ["getUsers"], params: ["from"], reason: "" }];
    await expect(generate(specs, { ...overlay, queryIdIgnores })).rejects.toThrow(
      "overlay.queryIdIgnores.getUsers: no top-level query input from",
    );
  });

  test("time entry from/to are plain query params, not filters", () => {
    expect(ops.getTimeEntries.query).toMatchObject({ from: "scalar", to: "scalar" });
    expect(ops.getTimeEntries.filters).not.toHaveProperty("from");
    expect(ops.getTimeEntries.filters).toHaveProperty("spent_on");
  });

  test("response shapes follow the spec", () => {
    expect(ops.getIssue.response).toEqual({ kind: "item", unwrap: "issue" });
    expect(ops.updateIssue.response).toEqual({ kind: "empty" });
    expect(ops.getTrackers.response).toEqual({ kind: "list", items: "trackers", paged: false });
    expect(ops.downloadAttachmentFile.response).toEqual({ kind: "binary" });
    expect(ops.uploadAttachmentFile.body).toEqual({ kind: "binary", key: "file" });
    expect(ops.getMyAccount.response).toEqual({ kind: "item", unwrap: "user" });
  });

  test("paths are relative with .json baked in", () => {
    for (const op of Object.values(ops)) {
      expect(op.path, op.id).not.toMatch(/^\/|\{format\}/);
    }
  });
});

describe("requiredness across versions", () => {
  type Journal = NonNullable<Issue["journals"]>[number];
  type Detail = Journal["details"][number];

  test("a property absent from 6.1 is optional even though 7.0 requires it", () => {
    expectTypeOf<Pick<CustomField, "is_for_all">>().toEqualTypeOf<{ is_for_all?: boolean }>();
  });

  test("a response Redmine can leave empty stays optional with and without includes", () => {
    const plain = (wiki: WikiNamespace) =>
      wiki.update({ project_id: 1, wiki_page_title: "Start", text: "t" });
    expectTypeOf<Awaited<ReturnType<typeof plain>>>().toEqualTypeOf<WikiPage | undefined>();
    const withAttachments = (wiki: WikiNamespace) =>
      wiki.update({ project_id: 1, wiki_page_title: "Start", text: "t", include: ["attachments"] });
    expectTypeOf<Awaited<ReturnType<typeof withAttachments>>>().toExtend<object | undefined>();
    expectTypeOf<undefined>().toExtend<Awaited<ReturnType<typeof withAttachments>>>();
  });

  test("a property Redmine 6.1 does not render stays optional", () => {
    expectTypeOf<WikiPage["project"]>().toEqualTypeOf<IdName | undefined>();
  });

  test("required lists that grew between spec revisions stay required", () => {
    expectTypeOf<Pick<Journal, "notes" | "details">>().toEqualTypeOf<{
      notes: string | null;
      details: Array<Detail>;
    }>();
    expectTypeOf<Pick<Detail, "old_value">>().toEqualTypeOf<{ old_value: string | null }>();
  });
});

describe("issue fields Redmine always sends", () => {
  const always = ["project", "tracker", "status", "priority", "author"] as const;
  type AlwaysSet = Pick<Issue, (typeof always)[number]>;

  test("are required in both issue schemas", () => {
    expectTypeOf<AlwaysSet>().toEqualTypeOf<Required<AlwaysSet>>();
    expectTypeOf<Pick<IssueSummary, keyof AlwaysSet>>().toEqualTypeOf<AlwaysSet>();
    expectTypeOf<AlwaysSet["project"]>().toEqualTypeOf<IdName>();
    expectTypeOf<NonNullable<Issue["parent"]>>().toEqualTypeOf<{ id: number }>();
    expectTypeOf<NonNullable<IssueSummary["parent"]>>().toEqualTypeOf<{ id: number }>();
  });
});
