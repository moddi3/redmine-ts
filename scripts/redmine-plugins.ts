import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import {
  at,
  composeWith,
  expect,
  requestJson,
  runSeed,
  smokeStep,
  waitForHttp,
} from "./redmine-docker.ts";

// The Redmines with plugins from docker/plugins/compose.yaml. They have their own env file, so the
// contract suites, which read .redmine/env.json, never see them.

const root = resolve(import.meta.dirname, "..");
const compose = composeWith(resolve(root, "docker/plugins/compose.yaml"));
const envFile = resolve(root, ".redmine/plugins.json");

const serverKeys = ["7.0", "6.1"] as const;

type ServerKey = (typeof serverKeys)[number];

const servers: Record<ServerKey, { service: string; baseUrl: string }> = {
  "7.0": { service: "redmine70-plugins", baseUrl: "http://localhost:3170" },
  "6.1": { service: "redmine61-plugins", baseUrl: "http://localhost:3161" },
};

/** One server's entry in .redmine/plugins.json. */
interface PluginServerEnv {
  baseUrl: string;
  adminKey: string;
  memberKey: string;
  doerKey: string;
  viewerKey: string;
  outsiderKey: string;
  projectIdentifier: string;
}

function asPluginServerEnv(value: unknown, name: string): PluginServerEnv {
  const entry = new Map<string, unknown>(
    typeof value === "object" && value !== null ? Object.entries(value) : [],
  );
  const field = (key: keyof PluginServerEnv) => {
    const text = entry.get(key);
    if (typeof text !== "string") {
      throw new Error(`${name} in ${envFile} has no ${key}, run \`up\` again`);
    }
    return text;
  };
  return {
    baseUrl: field("baseUrl"),
    adminKey: field("adminKey"),
    memberKey: field("memberKey"),
    doerKey: field("doerKey"),
    viewerKey: field("viewerKey"),
    outsiderKey: field("outsiderKey"),
    projectIdentifier: field("projectIdentifier"),
  };
}

const seedMarker = "REDMINE_PLUGINS_JSON ";

// Runs inside the container via `rails runner`. Every statement converges on the target state, so
// reruns change nothing. Redmine generates each API key once, and the keys leave the container only
// through the line it prints, which `up` writes to the git-ignored .redmine/plugins.json.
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

def seed_role(name, permissions)
  role = Role.find_by(name: name) || Role.new(name: name)
  role.permissions = permissions
  role.issues_visibility = 'all'
  role.save!
  role
end

admin = seed_user('admin', { admin: true, firstname: 'Redmine', lastname: 'Admin', mail: 'admin@example.net' }, 'plugins-admin-pass-1')
member = seed_user('member', { admin: false, firstname: 'Mia', lastname: 'Member', mail: 'member@example.net' }, 'plugins-member-pass-1')
doer = seed_user('doer', { admin: false, firstname: 'Dan', lastname: 'Doer', mail: 'doer@example.net' }, 'plugins-doer-pass-1')
viewer = seed_user('viewer', { admin: false, firstname: 'Vic', lastname: 'Viewer', mail: 'viewer@example.net' }, 'plugins-viewer-pass-1')
outsider = seed_user('outsider', { admin: false, firstname: 'Oli', lastname: 'Outsider', mail: 'outsider@example.net' }, 'plugins-outsider-pass-1')

editor_role = seed_role('Checklist Editor', %i[view_issues add_issues edit_issues add_issue_notes
                                               view_checklists edit_checklists done_checklists
                                               show_issue_templates edit_issue_templates])
doer_role = seed_role('Checklist Doer', %i[view_issues edit_issues add_issue_notes view_checklists done_checklists
                                           show_issue_templates])
viewer_role = seed_role('Checklist Viewer', %i[view_issues edit_issues add_issue_notes view_checklists])
outsider_role = seed_role('Issue Editor', %i[view_issues edit_issues add_issue_notes])

# Checklists has no project module. issue_templates has one.
project = Project.find_by(identifier: 'plugins-test') || Project.new(identifier: 'plugins-test')
project.name = 'Plugins Test'
project.is_public = false
project.tracker_ids = Tracker.pluck(:id)
project.enabled_module_names = %w[issue_tracking issue_templates]
project.save!

[[member, editor_role], [doer, doer_role], [viewer, viewer_role], [outsider, outsider_role]].each do |user, role|
  membership = Member.find_by(project_id: project.id, user_id: user.id) || Member.new(project: project, user: user)
  membership.role_ids = [role.id]
  membership.save!
end

puts '${seedMarker}' + JSON.generate(
  adminKey: admin.api_key,
  memberKey: member.api_key,
  doerKey: doer.api_key,
  viewerKey: viewer.api_key,
  outsiderKey: outsider.api_key,
  projectIdentifier: project.identifier
)
`;

async function up() {
  await compose("up", "-d");
  const started = Date.now();
  const results = await Promise.all(
    serverKeys.map(async (key) => {
      const { service, baseUrl } = servers[key];
      await waitForHttp(key, `${baseUrl}/`);
      const env = await runSeed(compose, service, seedRuby, seedMarker, (seeded) =>
        asPluginServerEnv(Object.assign({ baseUrl }, seeded), key),
      );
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

async function down() {
  await compose("down", "--volumes", "--remove-orphans");
}

async function readEnv(): Promise<Map<ServerKey, PluginServerEnv>> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(await readFile(envFile, "utf8"));
  } catch {
    throw new Error(`${envFile} missing or unreadable, run \`up\` first`);
  }
  const entries =
    typeof parsed === "object" && parsed !== null ? new Map(Object.entries(parsed)) : new Map();
  return new Map(serverKeys.map((key) => [key, asPluginServerEnv(entries.get(key), key)]));
}

/**
 * Proves the Checklists REST API answers. The member adds an item with an index-keyed
 * `checklists_attributes`, since Redmine answers 500 to an array. The doer, whose role has
 * `done_checklists` but not `edit_checklists`, marks it done. That update names the item's
 * `subject` again, because the plugin drops an update without it.
 */
async function smoke() {
  for (const [key, server] of await readEnv()) {
    const { baseUrl, adminKey, memberKey, doerKey, projectIdentifier } = server;
    const check = smokeStep(key);
    const subject = "Write the smoke test";
    let issueId = 0;
    let itemId = 0;

    const items = async () => {
      const { status, json } = await requestJson(
        baseUrl,
        memberKey,
        "GET",
        `/issues/${issueId}/checklists.json`,
      );
      expect(status === 200, `status ${status}`);
      const list = at(json, "checklists");
      expect(Array.isArray(list), `checklists ${JSON.stringify(json)}`);
      return list;
    };

    await check("POST /issues.json", async () => {
      const { status, json } = await requestJson(baseUrl, memberKey, "POST", "/issues.json", {
        issue: {
          project_id: projectIdentifier,
          subject: `plugin smoke ${new Date().toISOString()}`,
        },
      });
      expect(status === 201, `status ${status} ${JSON.stringify(json)}`);
      const id = at(json, "issue", "id");
      expect(typeof id === "number", `id ${JSON.stringify(id)}`);
      issueId = id;
      return `id=${issueId}`;
    });

    await check("PUT /issues/:id.json adds a checklist item", async () => {
      const { status } = await requestJson(baseUrl, memberKey, "PUT", `/issues/${issueId}.json`, {
        issue: { checklists_attributes: { "0": { subject, is_done: false } } },
      });
      expect(status === 204, `status ${status}`);
      const list = await items();
      const id = at(list, 0, "id");
      expect(
        list.length === 1 && typeof id === "number" && at(list, 0, "subject") === subject,
        `checklists ${JSON.stringify(list)}`,
      );
      itemId = id;
      return `item=${itemId}`;
    });

    await check("PUT /issues/:id.json ticks the item as the doer", async () => {
      const { status } = await requestJson(baseUrl, doerKey, "PUT", `/issues/${issueId}.json`, {
        issue: { checklists_attributes: { "0": { id: itemId, subject, is_done: true } } },
      });
      expect(status === 204, `status ${status}`);
      const list = await items();
      expect(at(list, 0, "is_done") === true, `checklists ${JSON.stringify(list)}`);
      return "is_done=true";
    });

    if (issueId) {
      await check("DELETE /issues/:id.json cleanup", async () => {
        const { status } = await requestJson(
          baseUrl,
          adminKey,
          "DELETE",
          `/issues/${issueId}.json`,
        );
        expect(status === 204, `status ${status}`);
        return `id=${issueId}`;
      });
    }
  }
}

const commands = {
  up,
  down,
  smoke,
};

function isCommand(name: string | undefined): name is keyof typeof commands {
  return name !== undefined && Object.hasOwn(commands, name);
}

const command = process.argv[2];
if (!isCommand(command)) {
  console.error(`usage: node scripts/redmine-plugins.ts <${Object.keys(commands).join("|")}>`);
  process.exit(2);
}
await commands[command]();
