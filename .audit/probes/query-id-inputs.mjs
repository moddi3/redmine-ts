// Which top-level inputs does Redmine ignore beside query_id? For every list that takes query_id, sends each
// top-level input alone, with a saved query, and checks whether it still changes the result. Run against the
// Docker servers:
//   node .audit/probes/query-id-inputs.mjs
// Creates public saved queries through `rails runner` and records through the API, and deletes them all.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const env = JSON.parse(readFileSync(new URL("../../.redmine/env.json", import.meta.url), "utf8"));
const compose = new URL("../../docker/compose.yaml", import.meta.url).pathname;
const services = { 6.1: "redmine61", "7.0": "redmine70" };

const QUERIES = `
u = User.where(admin: true).order(:id).first
if ARGV[0] == "delete"
  Query.where("name LIKE 'qid-probe-%'").destroy_all
else
  sorts = { ProjectQuery => "name", UserQuery => "login", TimeEntryQuery => "spent_on", IssueQuery => "id" }
  out = sorts.to_h do |k, field|
    q = k.new(name: "qid-probe-#{k.name}", user: u, visibility: Query::VISIBILITY_PUBLIC)
    q.filters = k == IssueQuery ? { "status_id" => { operator: "*", values: [""] } } : {}
    q.sort_criteria = [[field, "asc"]]
    q.save!
    [k.name, q.id]
  end
  puts "QID " + out.to_json
end`;

function rails(version, ...args) {
  const out = execFileSync(
    "docker",
    [
      "compose",
      "-f",
      compose,
      "exec",
      "-T",
      "-u",
      "redmine",
      services[version],
      "bin/rails",
      "runner",
      "-e",
      "production",
      QUERIES,
      ...args,
    ],
    { encoding: "utf8" },
  );
  return out.split("\n").find((l) => l.startsWith("QID "));
}

const rows = [
  "| version | path | input | alone | with query_id | query_id alone | beside query_id |",
  "| --- | --- | --- | --- | --- | --- | --- |",
];
for (const version of ["6.1", "7.0"]) {
  const { baseUrl, adminKey, projectIdentifier: home } = env[version];
  const req = async (method, path, body) => {
    const r = await fetch(`${baseUrl}/${path}`, {
      method,
      headers: { "X-Redmine-API-Key": adminKey, "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
    });
    const text = await r.text();
    if (!r.ok) throw new Error(`${method} ${path} ${r.status} ${text}`);
    return text ? JSON.parse(text) : null;
  };
  const Q = JSON.parse(rails(version).slice(4));
  const tag = `qidp${Date.now().toString(36)}`;
  const other = (
    await req("POST", "projects.json", {
      project: {
        name: `ZZ ${tag}`,
        identifier: tag,
        enabled_module_names: ["issue_tracking", "time_tracking"],
        tracker_ids: [1],
      },
    })
  ).project;
  const group = (await req("POST", "groups.json", { group: { name: tag } })).group;
  const activity = (await req("GET", "enumerations/time_entry_activities.json"))
    .time_entry_activities[0].id;
  const issues = [];
  const entries = [];
  try {
    for (const [project, day] of [
      [home, "2026-01-15"],
      [other.identifier, "2026-01-15"],
      [other.identifier, "2026-01-16"],
    ]) {
      const issue = (
        await req("POST", "issues.json", {
          issue: { project_id: project, subject: tag, tracker_id: 1 },
        })
      ).issue;
      issues.push(issue.id);
      entries.push(
        (
          await req("POST", "time_entries.json", {
            time_entry: { issue_id: issue.id, hours: 1, spent_on: day, activity_id: activity },
          })
        ).time_entry.id,
      );
    }
    const lists = {
      "issues.json": ["issues", Q.IssueQuery, (x) => x.id, ["sort=id:desc", "include=relations"]],
      [`projects/${other.identifier}/issues.json`]: [
        "issues",
        Q.IssueQuery,
        (x) => x.id,
        ["sort=id:desc", "include=relations"],
      ],
      "projects.json": [
        "projects",
        Q.ProjectQuery,
        (x) => x.name,
        ["sort=name:desc", "include=trackers"],
      ],
      "users.json": [
        "users",
        Q.UserQuery,
        (x) => x.login,
        ["sort=login:desc", "name=zzznomatch", `group_id=${group.id}`],
      ],
      "time_entries.json": [
        "time_entries",
        Q.TimeEntryQuery,
        (x) => x.spent_on,
        ["sort=spent_on:desc", "from=2099-01-01", "to=2000-01-01"],
      ],
      [`projects/${other.identifier}/time_entries.json`]: [
        "time_entries",
        Q.TimeEntryQuery,
        (x) => x.spent_on,
        ["sort=spent_on:desc", "from=2099-01-01", "to=2000-01-01"],
      ],
    };
    for (const [path, [key, qid, show, inputs]] of Object.entries(lists)) {
      const seen = async (query) => {
        const body = await req("GET", `${path}?limit=100&${query}`);
        const include = query.match(/include=(\w+)/)?.[1];
        const items = body[key].map(show).join(",");
        return include ? `${items} ${include}:${body[key].every((x) => include in x)}` : items;
      };
      const bare = await seen(`query_id=${qid}`);
      for (const input of inputs) {
        const withQuery = await seen(`query_id=${qid}&${input}`);
        const alone = await seen(input);
        const verdict = input.startsWith("include")
          ? "applied"
          : alone === bare
            ? "no effect alone"
            : withQuery === bare
              ? "ignored"
              : "applied";
        rows.push(
          `| ${version} | ${path.replace(other.identifier, "{other}")} | ${input} | ${alone} | ${withQuery} | ${bare} | ${verdict} |`,
        );
      }
    }
    const scoped = async (path, k) =>
      [...new Set((await req("GET", path))[k].map((x) => x.project.name))].join(",");
    rows.push(
      `| ${version} | issues.json | project_id={other} | | ${await scoped(`issues.json?query_id=${Q.IssueQuery}&project_id=${other.identifier}`, "issues")} | | scopes |`,
    );
    rows.push(
      `| ${version} | projects/{other}/issues.json | (path) | | ${await scoped(`projects/${other.identifier}/issues.json?query_id=${Q.IssueQuery}`, "issues")} | | scopes |`,
    );
    rows.push(
      `| ${version} | time_entries.json | project_id={other} | | ${await scoped(`time_entries.json?query_id=${Q.TimeEntryQuery}&project_id=${other.identifier}`, "time_entries")} | | scopes |`,
    );
    rows.push(
      `| ${version} | projects/{other}/time_entries.json | (path) | | ${await scoped(`projects/${other.identifier}/time_entries.json?query_id=${Q.TimeEntryQuery}`, "time_entries")} | | scopes |`,
    );
  } finally {
    for (const id of entries) await req("DELETE", `time_entries/${id}.json`);
    for (const id of issues) await req("DELETE", `issues/${id}.json`);
    await req("DELETE", `projects/${other.id}.json`);
    await req("DELETE", `groups/${group.id}.json`);
    rails(version, "delete");
  }
}
console.log(rows.join("\n"));
