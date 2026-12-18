// Plain JS so `node` and `bun` run the built packages unchanged. Run `vp run -r build` and
// `node scripts/redmine-env.ts up` first.
import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseSync } from "vite-plus";
import { createRedmineMcpHandler } from "../packages/mcp/dist/index.mjs";
import { createRedmine, RedmineError } from "../packages/sdk/dist/index.mjs";
import { createRedmineTools } from "../packages/toolkit/dist/index.mjs";
import MISSING_ISSUE_ID from "../packages/toolkit/tests/missing-issue-id.json" with { type: "json" };

const runtime = globalThis.Bun ? `bun ${globalThis.Bun.version}` : `node ${process.versions.node}`;
function expect(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

async function errorKind(promise) {
  try {
    await promise;
    return "no error";
  } catch (error) {
    if (!(error instanceof RedmineError)) {
      throw error;
    }
    return error.kind;
  }
}

async function smoke(name, server) {
  const version = name.startsWith("6.1") ? "6.1" : "7.0";
  const rm = createRedmine({ baseUrl: server.baseUrl, auth: { apiKey: server.adminKey }, version });
  const severity = `cf_${server.customFields.Severity}`;
  const passed = [];
  let current;
  const check = async (label, fn) => {
    current = label;
    await fn();
    passed.push(label);
  };

  let issueId;
  try {
    await check("users.current", async () => {
      const me = await rm.users.current();
      expect(me.login === "admin", `login ${me.login}`);
    });

    await check("mcp http handler", async () => {
      const handle = createRedmineMcpHandler({ baseUrl: server.baseUrl, version });
      // A 2025-era tools/call, which a stateless server answers without a handshake.
      const call = (headers) =>
        handle(
          new Request("http://localhost/mcp", {
            method: "POST",
            headers: {
              "content-type": "application/json",
              accept: "application/json, text/event-stream",
              ...headers,
            },
            body: JSON.stringify({
              jsonrpc: "2.0",
              id: 1,
              method: "tools/call",
              params: { name: "users_current", arguments: {} },
            }),
          }),
        );
      const refused = await call({});
      expect(refused.status === 401, `no key answered ${refused.status}`);
      const body = await (await call({ "X-Redmine-API-Key": server.adminKey })).text();
      const message = JSON.parse(/^data: (.*)$/m.exec(body)?.[1] ?? body);
      expect(message.result?.structuredContent?.login === "admin", body.slice(0, 200));
    });

    await check("toolkit call", async () => {
      const redmine = createRedmineTools({
        baseUrl: server.baseUrl,
        auth: { apiKey: server.adminKey },
        version,
      });
      const result = await redmine.call("users_current", {});
      expect(result.structuredContent?.login === "admin", JSON.stringify(result).slice(0, 200));
    });

    await check("issues.create", async () => {
      const created = await rm.issues.create({
        project_id: server.projectIdentifier,
        subject: `runtime smoke ${runtime} ${Date.now()}`,
        custom_fields: [{ id: server.customFields.Severity, value: "S3" }],
      });
      issueId = created.id;
    });

    await check("issues.update", () =>
      rm.issues.update({ issue_id: issueId, notes: `noted by ${runtime}` }),
    );

    await check("issues.get include", async () => {
      const issue = await rm.issues.get({
        issue_id: issueId,
        include: ["journals", "allowed_statuses"],
      });
      expect(
        issue.journals.some((journal) => journal.notes === `noted by ${runtime}`),
        "note missing from journals",
      );
      expect(issue.allowed_statuses.length > 0, "no allowed_statuses");
    });

    await check("issues.list where", async () => {
      const where = { project_id: server.projectIdentifier, status_id: "open", [severity]: "S3" };
      const ids = [];
      for await (const issue of rm.issues.list({ where, pageSize: 2 })) {
        ids.push(issue.id);
      }
      expect(ids.includes(issueId), `#${issueId} not in filtered list`);
      const count = await rm.issues.list({ where }).count();
      expect(count === ids.length, `count ${count}, iterated ${ids.length}`);
    });

    await check("attachments round-trip", async () => {
      const bytes = Uint8Array.from({ length: 4096 }, (_, i) => (i * 7 + 3) % 256);
      const upload = await rm.attachments.upload({
        file: new Blob([bytes]),
        filename: "smoke.bin",
      });
      await rm.issues.update({ issue_id: issueId, uploads: [upload] });
      const issue = await rm.issues.get({ issue_id: issueId, include: ["attachments"] });
      const download = await rm.attachments.download(issue.attachments[0]);
      const received = await download.bytes();
      expect(
        received.length === bytes.length && received.every((byte, i) => byte === bytes[i]),
        `downloaded ${received.length} bytes that differ from the upload`,
      );
    });

    await check("inline upload", async () => {
      await rm.issues.update({
        issue_id: issueId,
        uploads: [{ file: new Blob([`sent by ${runtime}`]).stream(), filename: "inline.txt" }],
      });
      const issue = await rm.issues.get({ issue_id: issueId, include: ["attachments"] });
      const attached = issue.attachments.find((attachment) => attachment.filename === "inline.txt");
      const text =
        attached &&
        new TextDecoder().decode(await (await rm.attachments.download(attached)).bytes());
      expect(text === `sent by ${runtime}`, `inline.txt holds ${JSON.stringify(text)}`);
    });

    await check("mcp upload link", async () => {
      const handle = createRedmineMcpHandler({
        baseUrl: server.baseUrl,
        version,
        publicUrl: "http://localhost/team/mcp",
      });
      const listed = await handle(
        new Request("http://localhost/team/mcp", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            accept: "application/json, text/event-stream",
            "X-Redmine-API-Key": server.adminKey,
          },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "attachments_upload_link",
              arguments: { files: [{ filename: "linked.txt", content_type: "text/plain" }] },
            },
          }),
        }),
      );
      const body = await listed.text();
      const message = JSON.parse(/^data: (.*)$/m.exec(body)?.[1] ?? body);
      const url = message.result?.structuredContent?.links?.[0]?.url;
      expect(url?.startsWith("http://localhost/team/mcp/uploads/"), body.slice(0, 200));
      const sent = await handle(
        new Request(url, {
          method: "POST",
          body: new Blob([`linked by ${runtime}`]).stream(),
          duplex: "half",
        }),
      );
      expect(sent.status === 201, `the link answered ${sent.status}`);
      const ref = await sent.json();
      await rm.issues.update({ issue_id: issueId, uploads: [ref] });
      const issue = await rm.issues.get({ issue_id: issueId, include: ["attachments"] });
      const attached = issue.attachments.find((attachment) => attachment.filename === "linked.txt");
      const text =
        attached &&
        new TextDecoder().decode(await (await rm.attachments.download(attached)).bytes());
      expect(text === `linked by ${runtime}`, `linked.txt holds ${JSON.stringify(text)}`);
      const again = await handle(new Request(url, { method: "POST", body: "x" }));
      expect(again.status === 404, `a used link answered ${again.status}`);
    });

    await check("422 validation", async () => {
      const kind = await errorKind(rm.issues.update({ issue_id: issueId, subject: "" }));
      expect(kind === "validation", `got ${kind}`);
    });

    await check("412 switch_user_rejected", async () => {
      const kind = await errorKind(rm.with({ as: "no-such-user" }).users.current());
      expect(kind === "switch_user_rejected", `got ${kind}`);
    });

    if (version === "6.1") {
      await check("version gate", async () => {
        const kind = await errorKind(rm.groups.removeUsers({ group_id: 1, user_ids: [1] }));
        expect(kind === "unsupported_version", `got ${kind}`);
      });
    }

    await check("issues.delete", async () => {
      await rm.issues.delete({ issue_id: issueId });
      const kind = await errorKind(rm.issues.get({ issue_id: issueId }));
      issueId = undefined;
      expect(kind === "not_found", `deleted issue answered ${kind}`);
    });

    console.log(`PASS ${name} ${runtime}: ${passed.join(", ")}`);
    return true;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.log(`FAIL ${name} ${runtime} ${current}: ${reason}`);
    if (issueId) {
      await rm.issues.delete({ issue_id: issueId }).catch(() => {});
    }
    return false;
  }
}

const { ajv: AJV, cfworker: CFWORKER } = MISSING_ISSUE_ID;
const REFUSAL = `import(${JSON.stringify(new URL("../packages/toolkit/dist/index.mjs", import.meta.url).href)})
  .then(({ createRedmineTools }) => createRedmineTools({
    baseUrl: "http://redmine.test",
    auth: { apiKey: "test-key" },
    fetch: () => { throw new Error("the tools sent a request"); },
  }).call("issues_get", {}))
  .then((result) => process.stdout.write(result.content[0].text));`;

// Bun 1.4.5 with --conditions=workerd or browser still resolves "#validator" to the Ajv entry and answers with the Ajv text.
const CONDITIONS = globalThis.Bun
  ? [[undefined, AJV]]
  : [
      [undefined, AJV],
      ["workerd", CFWORKER],
      ["browser", CFWORKER],
    ];

function validatorConditions() {
  const failed = [];
  for (const [condition, wanted] of CONDITIONS) {
    const flags = condition === undefined ? [] : [`--conditions=${condition}`];
    const text = execFileSync(process.execPath, [...flags, "-e", REFUSAL], { encoding: "utf8" });
    if (text !== wanted) {
      failed.push(`${condition ?? "default"} gave ${JSON.stringify(text)}`);
    }
  }
  console.log(
    failed.length === 0
      ? `PASS validator conditions ${runtime}: ${CONDITIONS.map(([condition]) => condition ?? "default").join(", ")}`
      : `FAIL validator conditions ${runtime}: ${failed.join("; ")}`,
  );
  return failed.length === 0;
}

const PUBLIC_FUNCTIONS = [
  "createRedmineMcpHandler",
  "createRedmineMcpServer",
  "memoryGrantStore",
  "memoryUploadLinkStore",
];

const PUBLIC_TYPES = [
  "BearerGrant",
  "BearerVerifier",
  "GrantStore",
  "Observation",
  "RedmineMcpHandlerOptions",
  "RedmineMcpOptions",
  "RedmineOAuthOptions",
  "UploadLinkOptions",
  "UploadLinkStore",
];

function typeNames(node) {
  if (Array.isArray(node)) {
    return node.flatMap(typeNames);
  }
  if (typeof node !== "object" || node === null) {
    return [];
  }
  const own =
    node.type === "TSTypeReference" && node.typeName.type === "Identifier"
      ? [node.typeName.name]
      : node.type === "TSImportType"
        ? [`import(${JSON.stringify(node.source.value)})`]
        : [];
  return [...own, ...Object.values(node).flatMap(typeNames)];
}

function mcpNamesOnlyItsOwnTypes() {
  const path = new URL("../packages/mcp/dist/index.d.mts", import.meta.url);
  const { program } = parseSync("index.d.mts", readFileSync(path, "utf8"));
  const imported = new Map();
  const functions = new Map();
  const types = new Set();
  const exported = new Set();
  for (const node of program.body) {
    if (node.type === "ImportDeclaration") {
      for (const specifier of node.specifiers) {
        imported.set(specifier.local.name, node.source.value);
      }
    }
    if (node.type === "ExportNamedDeclaration") {
      for (const { exported: name } of node.specifiers) {
        exported.add(name.name ?? name.value);
      }
    }
    const declaration = node.type === "ExportNamedDeclaration" ? node.declaration : node;
    const name = declaration?.id?.name;
    if (name === undefined) {
      continue;
    }
    if (declaration !== node) {
      exported.add(name);
    }
    if (declaration.type === "TSDeclareFunction") {
      functions.set(name, [...(functions.get(name) ?? []), declaration]);
    } else if (declaration.type.startsWith("TS")) {
      types.add(name);
    }
  }
  const inspected = [...functions.keys()]
    .filter((name) => exported.has(name))
    .sort((a, b) => a.localeCompare(b));
  const exportedTypes = [...exported]
    .filter((name) => !functions.has(name))
    .sort((a, b) => a.localeCompare(b));
  const failed = [
    ...(inspected.join() === PUBLIC_FUNCTIONS.join()
      ? []
      : [`the exported functions are ${inspected.join(", ")}, not ${PUBLIC_FUNCTIONS.join(", ")}`]),
    ...(exportedTypes.join() === PUBLIC_TYPES.join()
      ? []
      : [`the exported types are ${exportedTypes.join(", ")}, not ${PUBLIC_TYPES.join(", ")}`]),
  ];
  for (const name of inspected) {
    const named = new Set(
      functions.get(name).flatMap(({ params, returnType }) => typeNames([params, returnType])),
    );
    for (const type of named) {
      if (type.startsWith("import(")) {
        failed.push(`${name} names a type through ${type}`);
      } else if (imported.get(type) === "@redmine-ts/toolkit") {
        failed.push(`${name} names ${type} from @redmine-ts/toolkit`);
      } else if (types.has(type) && !exported.has(type)) {
        failed.push(`${name} names ${type}, which the entry does not export`);
      }
    }
  }
  console.log(
    failed.length === 0
      ? `PASS mcp names only its own types ${runtime}: ${inspected.join(", ")}`
      : `FAIL mcp names only its own types ${runtime}: ${failed.join("; ")}`,
  );
  return failed.length === 0;
}

const PROBE = `import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { createRedmineMcpHandler } from "@redmine-ts/mcp";
const here = createRequire(import.meta.url);
const errorClassOf = async (name) => {
  const sdk = createRequire(here.resolve(name)).resolve("@redmine-ts/sdk");
  return (await import(pathToFileURL(sdk).href)).RedmineError;
};
const copies =
  (await errorClassOf("@redmine-ts/toolkit")) === (await errorClassOf("@redmine-ts/mcp"))
    ? "same"
    : "different";
const handle = createRedmineMcpHandler({
  baseUrl: "http://redmine.test",
  fetch: async (input) => {
    const { pathname } = new URL(String(input));
    return pathname === "/issues/8.json"
      ? new Response("Unauthorized", { status: 401, headers: { "x-request-id": "req-8" } })
      : new Response("{}", { status: 404, headers: { "content-type": "application/json" } });
  },
});
const answers = [];
for (const id of [7, 8]) {
  const response = await handle(
    new Request("http://localhost/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "X-Redmine-API-Key": "test-key",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id,
        method: "resources/read",
        params: { uri: \`redmine://issues/\${id}\` },
      }),
    }),
  );
  answers.push(await response.text());
}
process.stdout.write(JSON.stringify({ copies, answers }));
`;

const PACKAGES = new URL("../packages/", import.meta.url);

function install(name, target) {
  cpSync(new URL(`${name}/dist`, PACKAGES), join(target, "dist"), { recursive: true });
  cpSync(new URL(`${name}/package.json`, PACKAGES), join(target, "package.json"));
}

function layout(copies) {
  const root = mkdtempSync(join(tmpdir(), "redmine-ts-copies-"));
  const modules = join(root, "node_modules");
  for (const name of ["sdk", "toolkit", "mcp"]) {
    install(name, join(modules, "@redmine-ts", name));
  }
  if (copies === 2) {
    install("sdk", join(modules, "@redmine-ts", "toolkit", "node_modules", "@redmine-ts", "sdk"));
  }
  for (const name of ["toolkit", "mcp"]) {
    const { dependencies } = JSON.parse(
      readFileSync(new URL(`${name}/package.json`, PACKAGES), "utf8"),
    );
    for (const dependency of Object.keys(dependencies)) {
      const link = join(modules, dependency);
      if (dependency.startsWith("@redmine-ts/") || existsSync(link)) {
        continue;
      }
      mkdirSync(dirname(link), { recursive: true });
      const real = realpathSync(
        fileURLToPath(new URL(`${name}/node_modules/${dependency}`, PACKAGES)),
      );
      symlinkSync(real, link, "dir");
    }
  }
  writeFileSync(join(root, "probe.mjs"), PROBE);
  return root;
}

function resourceAnswers(copies) {
  const root = layout(copies);
  try {
    return execFileSync(process.execPath, [join(root, "probe.mjs")], {
      cwd: root,
      encoding: "utf8",
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function twoSdkCopies() {
  const one = JSON.parse(resourceAnswers(1));
  const two = JSON.parse(resourceAnswers(2));
  const failed = [
    ...(one.copies === "same" ? [] : ["the one-copy install loads two SDK copies"]),
    ...(two.copies === "different" ? [] : ["the two-copy install loads one SDK copy"]),
    ...(JSON.stringify(one.answers) === JSON.stringify(two.answers)
      ? []
      : [
          `one copy answers ${JSON.stringify(one.answers)}, two copies answer ${JSON.stringify(two.answers)}`,
        ]),
  ];
  console.log(
    failed.length === 0
      ? `PASS two SDK copies ${runtime}: resources/read answers a 404 and a 401 as with one copy`
      : `FAIL two SDK copies ${runtime}: ${failed.join("; ")}`,
  );
  return failed.length === 0;
}

let ok = [validatorConditions(), mcpNamesOnlyItsOwnTypes(), twoSdkCopies()].every(Boolean);
const env = JSON.parse(readFileSync(new URL("../.redmine/env.json", import.meta.url), "utf8"));
for (const [name, server] of Object.entries(env)) {
  ok = (await smoke(name, server)) && ok;
}
if (!ok) {
  process.exitCode = 1;
}
