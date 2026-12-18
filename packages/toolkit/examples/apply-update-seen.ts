import { createRedmine, RedmineError } from "@redmine-ts/sdk";
import { applyIssueUpdate, createLookups } from "@redmine-ts/toolkit/workflows";

const rm = createRedmine({
  baseUrl: "https://tracker.example.com",
  auth: { apiKey: process.env.REDMINE_API_KEY! },
});
const lookups = createLookups(rm);

const read = await rm.issues.get({ issue_id: 4812, include: ["journals"] });
const seen = Math.max(0, ...read.journals.map((journal) => journal.id));
try {
  const result = await applyIssueUpdate(rm, lookups(), {
    issue_id: 4812,
    status: "Resolved",
    notes: "Fixed in 2.4.1.",
    seen_journal_id: seen,
  });
  if (result.outcome === "written" && result.journals_after_write?.unseen.length) {
    console.warn(
      "Added since the check:",
      result.journals_after_write.unseen.map(({ id }) => id),
    );
  }
} catch (error) {
  if (!RedmineError.is(error, "conflict") || !("reason" in error.data)) {
    throw error;
  }
  console.log(
    error.data.reason === "journal_unknown"
      ? `Nothing was sent. #4812 has no journal ${seen} that this key can see.`
      : `Nothing was sent. #4812 has ${error.data.journals.length} new journals.`,
  );
}
