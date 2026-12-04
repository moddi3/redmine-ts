import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { promisify } from "node:util";
import { asServerEnv, parseEnvFile } from "./env-file.ts";
import type { ServerEnv } from "./env-file.ts";

const run = promisify(execFile);

const root = resolve(import.meta.dirname, "..");
const composeFile = resolve(root, "docker/compose.yaml");
const envFile = resolve(root, ".redmine/env.json");

const serverKeys = ["7.0", "6.1", "7.0-subpath"] as const;

type ServerKey = (typeof serverKeys)[number];

const servers: Record<ServerKey, { service: string; baseUrl: string }> = {
  "7.0": { service: "redmine70", baseUrl: "http://localhost:3070" },
  "6.1": { service: "redmine61", baseUrl: "http://localhost:3061" },
  "7.0-subpath": { service: "redmine70-subpath", baseUrl: "http://localhost:3071/redmine" },
};

const adminPassword = "sdk-admin-pass-1";
// Fixed keys keep .redmine/env.json valid in every checkout even when a container gets recreated.
const adminKey = "0d1e2a3d4b5e6e7f8a9b0c1d2e3f4a5b6c7d8e9f";
const userKey = "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b";
const userPassword = "sdk-user-pass-1";
const ownEditorPassword = "sdk-own-editor-pass-1";
// The OAuth application the MCP server's contract tests sign in through, fixed like the keys.
const oauthClientId = "redmine-mcp-contract";
const oauthClientSecret = "redmine-mcp-contract-secret";
const seedMarker = "REDMINE_ENV_JSON ";
const bootTimeoutMs = 10 * 60_000;

// Runs inside the container via `rails runner`. Every statement converges on the target state, so reruns change nothing.
const seedRuby = `
Setting.rest_api_enabled = '1'

Redmine::DefaultData::Loader.load('en') if Redmine::DefaultData::Loader.no_data?

def seed_user(login, attrs, password)
  user = User.find_by(login: login) || User.new(login: login)
  user.assign_attributes(attrs.merge(status: User::STATUS_ACTIVE, language: 'en'))
  user.password = user.password_confirmation = password
  user.must_change_passwd = false
  user.save!
  user
end

def seed_api_key(user, value)
  token = Token.find_by(user_id: user.id, action: 'api') || Token.create!(user: user, action: 'api')
  token.update_column(:value, value) unless token.value == value
end

admin = seed_user('admin', { admin: true, firstname: 'Redmine', lastname: 'Admin', mail: 'admin@example.net' }, '${adminPassword}')
jsmith = seed_user('jsmith', { admin: false, firstname: 'John', lastname: 'Smith', mail: 'jsmith@example.net' }, '${userPassword}')
seed_api_key(admin, '${adminKey}')
seed_api_key(jsmith, '${userKey}')

project = Project.find_by(identifier: 'sdk-test') || Project.new(identifier: 'sdk-test')
project.name = 'SDK Test'
project.is_public = true
project.tracker_ids = Tracker.pluck(:id)
project.enabled_module_names = %w[issue_tracking time_tracking wiki news files documents]
project.save!

developer = Role.find_by!(name: 'Developer')
member = Member.find_by(project_id: project.id, user_id: jsmith.id) || Member.new(project: project, user: jsmith)
member.role_ids = [developer.id]
member.save!

# Edits only its own issues and adds no notes, so Redmine answers 204 to its update of another author's issue and drops the files.
own_editor_role = Role.find_by(name: 'Own Issues Editor') || Role.new(name: 'Own Issues Editor')
own_editor_role.permissions = [:view_issues, :add_issues, :edit_own_issues]
own_editor_role.save!
own_editor = seed_user('oeditor', { admin: false, firstname: 'Olive', lastname: 'Editor', mail: 'oeditor@example.net' }, '${ownEditorPassword}')
own_editor_member = Member.find_by(project_id: project.id, user_id: own_editor.id) || Member.new(project: project, user: own_editor)
own_editor_member.role_ids = [own_editor_role.id]
own_editor_member.save!

def seed_issue_field(name, multiple)
  field = IssueCustomField.find_by(name: name) || IssueCustomField.new(name: name)
  field.field_format = 'list'
  field.possible_values = %w[a b c] if multiple
  field.possible_values = %w[S1 S2 S3] unless multiple
  field.multiple = multiple
  field.is_for_all = true
  field.is_filter = true
  field.is_required = false
  field.tracker_ids = Tracker.pluck(:id)
  field.save!
  field
end

severity = seed_issue_field('Severity', false)
tags = seed_issue_field('Tags', true)

raise 'no time entry activities' unless TimeEntryActivity.active.exists?

# Loopback redirect URIs match on any port, so the tests may listen anywhere.
app = Doorkeeper::Application.find_by(uid: '${oauthClientId}') || Doorkeeper::Application.new(uid: '${oauthClientId}')
app.name = 'redmine-mcp contract tests'
app.redirect_uri = "http://127.0.0.1/mcp/oauth/redmine/callback\nhttp://127.0.0.1/redmine/mcp/oauth/redmine/callback"
app.scopes = Redmine::AccessControl.permissions.map(&:name).join(' ')
app.confidential = true
unless app.secret.present? && Doorkeeper::Application.secret_matches?('${oauthClientSecret}', app.secret)
  Doorkeeper::Application.secret_strategy.store_secret(app, :secret, '${oauthClientSecret}')
end
app.save! if app.changed?

puts '${seedMarker}' + JSON.generate(
  adminKey: admin.reload.api_key,
  userKey: jsmith.reload.api_key,
  projectIdentifier: project.identifier,
  customFields: { Severity: severity.id, Tags: tags.id }
)
`;

async function compose(...args: Array<string>) {
  return run("docker", ["compose", "-f", composeFile, ...args], { maxBuffer: 64 * 1024 * 1024 });
}

async function waitForHttp(key: ServerKey) {
  const url = `${servers[key].baseUrl}/`;
  const deadline = Date.now() + bootTimeoutMs;
  for (;;) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (response.ok) {
        return;
      }
    } catch {}
    if (Date.now() > deadline) {
      throw new Error(`${key}: no HTTP answer from ${url} within boot timeout`);
    }
    await new Promise((done) => {
      setTimeout(done, 2000);
    });
  }
}

async function seed(key: ServerKey): Promise<ServerEnv> {
  const { service, baseUrl } = servers[key];
  const { stdout } = await compose(
    "exec",
    "-T",
    "-u",
    "redmine",
    service,
    "bin/rails",
    "runner",
    "-e",
    "production",
    seedRuby,
  );
  const line = stdout.split("\n").find((l) => l.startsWith(seedMarker));
  if (!line) {
    throw new Error(`${key}: seed printed no result:\n${stdout}`);
  }
  const seeded: unknown = JSON.parse(line.slice(seedMarker.length));
  return asServerEnv(Object.assign({ baseUrl }, seeded), key);
}

async function up() {
  await compose("up", "-d");
  const started = Date.now();
  const results = await Promise.all(
    serverKeys.map(async (key) => {
      await waitForHttp(key);
      const env = await seed(key);
      console.log(
        `${key}: ready and seeded (${Math.round((Date.now() - started) / 1000)}s after start)`,
      );
      return [key, env] as const;
    }),
  );
  await mkdir(dirname(envFile), { recursive: true });
  await writeFile(envFile, JSON.stringify(Object.fromEntries(results), null, 2) + "\n");
  console.log(`wrote ${envFile}`);
}

async function readEnv(): Promise<Map<string, ServerEnv>> {
  try {
    return parseEnvFile(await readFile(envFile, "utf8"));
  } catch {
    throw new Error(`${envFile} missing or unreadable, run \`up\` first`);
  }
}

async function down() {
  await compose("down", "--volumes", "--remove-orphans");
}

type Json = null | boolean | number | string | Array<Json> | JsonObject;

interface JsonObject {
  [key: string]: Json;
}

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isJson(value: unknown): value is Json {
  if (Array.isArray(value)) {
    return value.every(isJson);
  }
  if (isJsonObject(value)) {
    return Object.values(value).every(isJson);
  }
  return value === null || ["boolean", "number", "string"].includes(typeof value);
}

function parseJson(text: string): Json {
  const parsed: unknown = JSON.parse(text);
  if (!isJson(parsed)) {
    throw new Error(`not JSON: ${text}`);
  }
  return parsed;
}

/** The value at `path` inside a JSON response, or undefined where the path leaves it. */
function at(value: Json | undefined, ...path: Array<string | number>): Json | undefined {
  let here = value;
  for (const key of path) {
    if (typeof key === "number" && Array.isArray(here)) {
      here = here[key];
    } else if (typeof key === "string" && isJsonObject(here)) {
      here = here[key];
    } else {
      return undefined;
    }
  }
  return here;
}

function expect(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

async function smoke() {
  const env = await readEnv();
  let failed = false;

  for (const key of serverKeys) {
    const server = env.get(key);
    if (server === undefined) {
      throw new Error(`${envFile} has no ${key} server, run \`up\` again`);
    }
    const { baseUrl, adminKey, projectIdentifier, customFields } = server;

    const call = async (method: string, path: string, body?: unknown) => {
      const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers: {
          "X-Redmine-API-Key": adminKey,
          Accept: "application/json",
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await response.text();
      return { status: response.status, json: text ? parseJson(text) : undefined };
    };

    const check = async (name: string, fn: () => Promise<string>) => {
      try {
        console.log(`PASS ${key} ${name}: ${await fn()}`);
      } catch (error) {
        failed = true;
        console.log(
          `FAIL ${key} ${name}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    };

    let issueId = 0;

    await check("GET /users/current.json", async () => {
      const { status, json } = await call("GET", "/users/current.json");
      expect(status === 200, `status ${status}`);
      const login = at(json, "user", "login");
      expect(login === "admin", `login ${String(login)}`);
      return `login=${login}`;
    });

    await check("POST /issues.json with Severity", async () => {
      const { status, json } = await call("POST", "/issues.json", {
        issue: {
          project_id: projectIdentifier,
          subject: `smoke ${new Date().toISOString()}`,
          custom_fields: [{ id: customFields.Severity, value: "S2" }],
        },
      });
      expect(status === 201, `status ${status} ${JSON.stringify(json)}`);
      const id = at(json, "issue", "id");
      expect(typeof id === "number", `id ${JSON.stringify(id)}`);
      issueId = id;
      return `id=${issueId}`;
    });

    await check("GET /issues/:id.json round-trip", async () => {
      const { status, json } = await call("GET", `/issues/${issueId}.json`);
      expect(status === 200, `status ${status}`);
      const fields = at(json, "issue", "custom_fields");
      const severity = Array.isArray(fields)
        ? fields.find((field) => at(field, "id") === customFields.Severity)
        : undefined;
      const value = at(severity, "value");
      expect(value === "S2", `Severity ${JSON.stringify(severity)}`);
      return `Severity=${value}`;
    });

    await check("GET /issues.json?limit=1", async () => {
      const { status, json } = await call("GET", "/issues.json?limit=1");
      expect(status === 200, `status ${status}`);
      const issues = at(json, "issues");
      const count = Array.isArray(issues) ? issues.length : undefined;
      expect(count === 1 && at(json, "limit") === 1, `got ${count} issues`);
      return `total_count=${JSON.stringify(at(json, "total_count"))}`;
    });

    if (issueId) {
      await check("DELETE /issues/:id.json cleanup", async () => {
        const { status } = await call("DELETE", `/issues/${issueId}.json`);
        expect(status === 204, `status ${status}`);
        return `id=${issueId}`;
      });
    }
  }

  if (failed) {
    process.exitCode = 1;
  }
}

const commands = {
  up,
  down,
  env: async () =>
    process.stdout.write(JSON.stringify(Object.fromEntries(await readEnv()), null, 2) + "\n"),
  smoke,
};

function isCommand(name: string | undefined): name is keyof typeof commands {
  return name !== undefined && Object.hasOwn(commands, name);
}

const command = process.argv[2];
if (!isCommand(command)) {
  console.error(`usage: node scripts/redmine-env.ts <${Object.keys(commands).join("|")}>`);
  process.exit(2);
}
await commands[command]();
