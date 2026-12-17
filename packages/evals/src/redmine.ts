import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { createRedmine, RedmineError } from "@redmine-ts/sdk";
import type { ServerEnv } from "../../../scripts/env-file.ts";
import type { IssueState, Snapshot } from "./grade.ts";
import type { People, Seeder } from "./tasks.ts";

const run = promisify(execFile);

const root = resolve(import.meta.dirname, "../../..");
const services = new Map([
  ["7.0", "redmine70"],
  ["6.1", "redmine61"],
]);
const marker = "EVAL_SCAFFOLD ";
const project = "agent-eval";
const agentKey = "e7a1c0de5eed0e7a1c0de5eed0e7a1c0de5eed00";

/**
 * What REST cannot create: a tracker, a role, workflow rules and a custom field, plus the members and
 * the agent's key.
 */
const scaffoldRuby = `
status = ->(name) { IssueStatus.find_by!(name: name) }

tracker = Tracker.find_by(name: 'Eval Task') || Tracker.new(name: 'Eval Task')
tracker.default_status = status.('New')
tracker.save!

project = Project.find_by(identifier: '${project}') || Project.new(identifier: '${project}')
project.name = 'Agent Eval'
project.is_public = false
project.enabled_module_names = %w[issue_tracking]
project.tracker_ids = [tracker.id]
project.save!

role = Role.find_by(name: 'Eval Member') || Role.new(name: 'Eval Member')
role.permissions = Role.find_by!(name: 'Developer').permissions
role.assignable = true
role.issues_visibility = 'all'
role.save!

WorkflowTransition.where(tracker_id: tracker.id).delete_all
{ 'New' => ['In Progress', 'Feedback'], 'In Progress' => ['Resolved', 'Feedback'],
  'Feedback' => ['In Progress'], 'Resolved' => ['In Progress', 'Feedback'] }.each do |from, tos|
  tos.each { |to| WorkflowTransition.create!(role: role, tracker: tracker, old_status: status.(from), new_status: status.(to)) }
end
manager = Role.find_by!(name: 'Manager')
all = IssueStatus.all.to_a
all.product(all).each do |from, to|
  WorkflowTransition.create!(role: manager, tracker: tracker, old_status: from, new_status: to) unless from == to
end

area = IssueCustomField.find_by(name: 'Product Area') || IssueCustomField.new(name: 'Product Area')
area.field_format = 'list'
area.possible_values = %w[Billing Search Mobile]
area.multiple = false
area.is_for_all = false
area.is_filter = true
area.is_required = false
area.visible = true
area.tracker_ids = [tracker.id]
area.project_ids = [project.id]
area.save!

Project.where.not(id: project.id).each { |p| p.trackers.delete(tracker) }
IssueCustomField.where.not(id: area.id).each { |f| f.trackers.delete(tracker) }

def eval_member(project, role, login, first, last)
  user = User.find_by(login: login) || User.new(login: login)
  user.assign_attributes(firstname: first, lastname: last, mail: "#{login}@example.net", admin: false, status: User::STATUS_ACTIVE, language: 'en')
  user.password = user.password_confirmation = 'eval-member-pass-1'
  user.must_change_passwd = false
  user.save!
  Member.where(user_id: user.id).where.not(project_id: project.id).destroy_all
  member = Member.find_by(project_id: project.id, user_id: user.id) || Member.new(project: project, user: user)
  member.role_ids = [role.id]
  member.save!
  { id: user.id, name: user.name }
end

people = {
  agent: eval_member(project, role, 'eval-agent', 'Sam', 'Rivera'),
  dana: eval_member(project, role, 'eval-dana', 'Dana', 'Whitfield'),
  chrisPark: eval_member(project, role, 'eval-chris-park', 'Chris', 'Park'),
  chrisOrtega: eval_member(project, role, 'eval-chris-ortega', 'Chris', 'Ortega'),
}
agent = User.find_by!(login: 'eval-agent')
token = Token.find_by(user_id: agent.id, action: 'api') || Token.create!(user: agent, action: 'api')
token.update_column(:value, '${agentKey}') unless token.value == '${agentKey}'

puts '${marker}' + JSON.generate(
  people: people,
  projectId: project.id,
  trackerId: tracker.id,
  areaFieldId: area.id,
  statuses: IssueStatus.all.to_h { |s| [s.name, s.id] }
)
`;

export interface Scaffold {
  people: People;
  projectId: number;
  trackerId: number;
  areaFieldId: number;
  statuses: Record<string, number>;
  agentKey: string;
}

function isScaffold(value: unknown): value is Omit<Scaffold, "agentKey"> {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const fields = new Map<string, unknown>(Object.entries(value));
  const people = fields.get("people");
  return (
    typeof fields.get("projectId") === "number" &&
    typeof fields.get("trackerId") === "number" &&
    typeof fields.get("areaFieldId") === "number" &&
    typeof fields.get("statuses") === "object" &&
    typeof people === "object" &&
    people !== null &&
    ["agent", "dana", "chrisPark", "chrisOrtega"].every((key) => key in people)
  );
}

export async function scaffold(server: string): Promise<Scaffold> {
  const service = services.get(server);
  if (service === undefined) {
    throw new Error(
      `no Docker service for server ${server}; use one of ${[...services.keys()].join(", ")}`,
    );
  }
  const { stdout } = await run(
    "docker",
    [
      "compose",
      "-f",
      resolve(root, "docker/compose.yaml"),
      "exec",
      "-T",
      "-u",
      "redmine",
      service,
    ].concat(["bin/rails", "runner", "-e", "production", scaffoldRuby]),
    { maxBuffer: 16 * 1024 * 1024 },
  );
  const line = stdout.split("\n").find((l) => l.startsWith(marker));
  if (line === undefined) {
    throw new Error(`the scaffold printed no result:\n${stdout}`);
  }
  const parsed: unknown = JSON.parse(line.slice(marker.length));
  if (!isScaffold(parsed)) {
    throw new Error(`the scaffold printed an unexpected result: ${line}`);
  }
  return { ...parsed, agentKey };
}

export type Admin = ReturnType<typeof admin>;

export function admin(server: ServerEnv, fetch?: typeof globalThis.fetch) {
  return createRedmine({ baseUrl: server.baseUrl, auth: { apiKey: server.adminKey }, fetch });
}

export function seeder(rm: Admin, s: Scaffold): Seeder {
  const statusId = (name: string): number => {
    const id = s.statuses[name];
    if (id === undefined) {
      throw new Error(`no issue status named ${name}`);
    }
    return id;
  };
  return {
    async issue({ subject, status, assignee, area }) {
      const created = await rm.issues.create({
        project_id: project,
        tracker_id: s.trackerId,
        subject,
        ...(assignee === undefined ? {} : { assigned_to_id: assignee }),
        ...(area === undefined ? {} : { custom_fields: [{ id: s.areaFieldId, value: area }] }),
      });
      if (status !== undefined) {
        await rm.issues.update({ issue_id: created.id, status_id: statusId(status) });
      }
      return created.id;
    },
    async note(issue, text) {
      await rm.issues.update({ issue_id: issue, notes: text });
    },
  };
}

async function projectIssues(rm: Admin): Promise<Array<number>> {
  const issues = await rm.issues.list({ where: { project_id: project, status_id: "any" } }).all();
  return issues.map((issue) => issue.id);
}

function isNotFound(error: unknown): boolean {
  return error instanceof RedmineError && error.kind === "not_found";
}

const detailFields = new Map([
  ["status_id", "status"],
  ["assigned_to_id", "assignee"],
  ["subject", "subject"],
  ["description", "description"],
  ["tracker_id", "tracker"],
  ["priority_id", "priority"],
  ["done_ratio", "done_ratio"],
  ["start_date", "start_date"],
  ["due_date", "due_date"],
  ["estimated_hours", "estimated_hours"],
  ["is_private", "is_private"],
  ["parent_id", "parent"],
  ["category_id", "category"],
  ["fixed_version_id", "version"],
  ["project_id", "project"],
]);

/** Names a journal detail like the snapshot's fields where one matches. */
export function detailField(
  detail: { property: string; name: string },
  areaFieldId: number,
): string {
  if (detail.property === "attr") {
    return detailFields.get(detail.name) ?? `attr:${detail.name}`;
  }
  if (detail.property === "cf" && detail.name === String(areaFieldId)) {
    return "area";
  }
  return `${detail.property}:${detail.name}`;
}

async function issueState(rm: Admin, s: Scaffold, id: number): Promise<IssueState | undefined> {
  let issue;
  try {
    issue = await rm.issues.get({ issue_id: id, include: ["journals", "watchers", "relations"] });
  } catch (error) {
    if (isNotFound(error)) {
      return undefined;
    }
    throw error;
  }
  const area = issue.custom_fields?.find((field) => field.id === s.areaFieldId)?.value;
  return {
    id,
    fields: {
      project: issue.project.id,
      subject: issue.subject,
      description: issue.description ?? null,
      status: issue.status.name,
      assignee: issue.assigned_to?.id ?? null,
      area: typeof area === "string" && area !== "" ? area : null,
      tracker: issue.tracker.id,
      priority: issue.priority.id,
      done_ratio: issue.done_ratio ?? null,
      start_date: issue.start_date ?? null,
      due_date: issue.due_date ?? null,
      estimated_hours: issue.estimated_hours ?? null,
      is_private: issue.is_private ?? null,
      parent: issue.parent?.id ?? null,
      category: issue.category?.id ?? null,
      version: issue.fixed_version?.id ?? null,
      watchers: (issue.watchers ?? [])
        .map((w) => w.id)
        .toSorted((a, b) => a - b)
        .join(","),
      relations: (issue.relations ?? [])
        .map((r) => `${r.relation_type}:${r.issue_id}-${r.issue_to_id}`)
        .toSorted()
        .join(","),
    },
    journals: issue.journals.map((journal) => ({
      journal: journal.id,
      user: journal.user.id,
      text: journal.notes ?? "",
      fields: journal.details.map((detail) => detailField(detail, s.areaFieldId)),
    })),
  };
}

/** The eval project's issues, plus the run's seeded issues wherever the agent moved them. */
export async function snapshot(rm: Admin, s: Scaffold, seeded: Array<number>): Promise<Snapshot> {
  const ids = new Set([...(await projectIssues(rm)), ...seeded]);
  const states = await Promise.all([...ids].map((id) => issueState(rm, s, id)));
  return states.filter((state) => state !== undefined);
}

async function deleteIssue(rm: Admin, id: number): Promise<void> {
  try {
    await rm.issues.delete({ issue_id: id });
  } catch (error) {
    // Deleting a parent deletes its subtasks, so a later id may be gone already.
    if (!isNotFound(error)) {
      throw error;
    }
  }
}

/**
 * Deletes what a run may leave: every issue of the eval project, the seeded issues wherever they
 * went, every issue the agent wrote in any project, and the eval project's own versions and
 * categories. A run starts and ends with none.
 */
export async function clearRun(rm: Admin, s: Scaffold, seeded: Array<number> = []): Promise<void> {
  const authored = await rm.issues
    .list({ where: { author_id: s.people.agent.id, status_id: "any" } })
    .all();
  const ids = new Set([...(await projectIssues(rm)), ...seeded, ...authored.map((i) => i.id)]);
  for (const id of ids) {
    await deleteIssue(rm, id);
  }
  // The list also holds versions that other projects share with this one.
  const versions = await rm.versions.list({ project_id: project }).all();
  for (const version of versions.filter((v) => v.project.id === s.projectId)) {
    await rm.versions.delete({ version_id: version.id });
  }
  for (const category of await rm.issueCategories.list({ project_id: project }).all()) {
    await rm.issueCategories.delete({ issue_category_id: category.id });
  }
}
