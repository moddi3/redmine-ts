import { createRedmine } from "@redmine-ts/sdk";
import { applyIssueUpdate, createLookups } from "@redmine-ts/toolkit/workflows";

const rm = createRedmine({
  baseUrl: "https://tracker.example.com",
  auth: { apiKey: process.env.REDMINE_API_KEY! },
});
const lookups = createLookups(rm);

const result = await applyIssueUpdate(rm, lookups(), {
  issue_id: 4812,
  status: "In Progress",
  assignee: "me",
  notes: "Taking this.",
});

switch (result.outcome) {
  case "refused":
    console.error(result.refusals);
    break;
  case "unchanged":
    console.log("Nothing to change.");
    break;
  case "written":
    console.log(result.diff, result.not_applied, result.journal?.note);
    if (result.unverified !== undefined) {
      console.warn(`Saved, but reading the ${result.unverified} back failed.`);
    }
}
