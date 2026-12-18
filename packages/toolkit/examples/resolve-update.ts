import { createRedmine } from "@redmine-ts/sdk";
import { createLookups, resolveIssueUpdate } from "@redmine-ts/toolkit/workflows";

const rm = createRedmine({
  baseUrl: "https://tracker.example.com",
  auth: { apiKey: process.env.REDMINE_API_KEY! },
});
const lookups = createLookups(rm);

const resolved = await resolveIssueUpdate(rm, lookups(), {
  issue_id: 4812,
  status: "In Progress",
  assignee: "me",
  custom_fields: { Severity: "Major" },
});

if (resolved.refusals.length > 0) {
  console.error(resolved.refusals);
} else {
  console.log(resolved.diff);
  await rm.issues.update({ issue_id: 4812, ...resolved.changes, notes: "Taking this." });
}
