import { journalsAfter, RedmineError } from "@redmine-ts/sdk";
import type { Issue, Journal, RedmineErrorData } from "@redmine-ts/sdk";
import { z } from "zod";
import { fittingCount } from "../result-budget.ts";
import { journalUri } from "../text-resources.ts";
import type { Client, ToolContext } from "../tools.ts";
import type { Assert, Equals } from "./define.ts";
import { bestEffort, ToolError } from "../workflows/errors.ts";
import { journalEntry, labelsOf, resolveNames } from "../workflows/journals.ts";
import type { JournalsAfterWrite } from "../workflows/read-back.ts";

export const SEEN_JOURNAL_ID: z.ZodOptional<z.ZodInt> = z
  .int()
  .min(0)
  .describe(
    "The id of the newest journal you read, from issue_context or issues_get with journals; 0 if the issue had none. A newer journal refuses the write with unseen_journals.",
  )
  .optional();

export const PASS_SEEN_JOURNAL = "Pass seen_journal_id.";

export const AfterWrite: z.ZodObject<{
  seen_journal_id: z.ZodOptional<z.ZodInt>;
  unseen_after_write: z.ZodOptional<z.ZodArray<z.ZodInt>>;
}> = z.object({
  seen_journal_id: z
    .int()
    .optional()
    .describe(
      "With seen_journal_id: the newest journal id after the write, for the next write once you read unseen_after_write.",
    ),
  unseen_after_write: z
    .array(z.int())
    .optional()
    .describe(
      "Ids of journals above the seen_journal_id sent that are not this write's, added since the check. issue_context with journals_after reads them.",
    ),
});

type AfterWriteOutput = z.output<typeof AfterWrite>;

/**
 * Fails to compile when `AfterWrite` and `JournalsAfterWrite` drift apart. The result renames newest_journal_id
 * to seen_journal_id, for the next write, and lists the unseen journals by id.
 */
declare const _mirrors: [
  Assert<Equals<keyof JournalsAfterWrite, "newest_journal_id" | "unseen">>,
  Assert<
    Equals<AfterWriteOutput["seen_journal_id"], JournalsAfterWrite["newest_journal_id"] | undefined>
  >,
  Assert<
    Equals<
      NonNullable<AfterWriteOutput["unseen_after_write"]>[number],
      JournalsAfterWrite["unseen"][number]["id"]
    >
  >,
];

export function afterWriteResult(
  journals: JournalsAfterWrite | undefined,
): z.output<typeof AfterWrite> {
  if (journals === undefined) {
    return {};
  }
  const { newest_journal_id, unseen } = journals;
  return {
    seen_journal_id: newest_journal_id,
    ...(unseen.length > 0 && { unseen_after_write: unseen.map(({ id }) => id) }),
  };
}

type JournalConflict = Extract<RedmineErrorData, { kind: "conflict"; reason: string }>;

function isJournalConflict(error: unknown): error is RedmineError<JournalConflict> {
  return RedmineError.is(error, "conflict") && "reason" in error.data;
}

export async function refusingUnseen<T>(
  rm: Client,
  context: Pick<ToolContext, "lookups" | "budget">,
  write: () => Promise<T>,
): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (isJournalConflict(error)) {
      throw await unseenJournals(rm, context, error.data);
    }
    throw error;
  }
}

export async function checkSeenJournal(
  rm: Client,
  context: Pick<ToolContext, "lookups" | "budget">,
  issue: Issue,
  seen: number,
): Promise<void> {
  const { refusal, journals, newest_journal_id } = journalsAfter(issue.journals ?? [], seen);
  if (refusal !== null) {
    throw await unseenJournals(rm, context, {
      kind: "conflict",
      reason: refusal,
      issue_id: issue.id,
      last_journal_id: seen,
      newest_journal_id,
      journals,
    });
  }
}

function issueTheConflictLeavesOut(rm: Client, issue_id: number): Promise<Issue | undefined> {
  return bestEffort(
    () => rm.issues.get({ issue_id, include: ["journals", "attachments"] }),
    undefined,
  );
}

async function unseenJournals(
  rm: Client,
  { lookups, budget }: Pick<ToolContext, "lookups" | "budget">,
  conflict: JournalConflict,
): Promise<ToolError> {
  const { reason, issue_id, last_journal_id: seen } = conflict;
  const [issue, me] = await Promise.all([
    issueTheConflictLeavesOut(rm, issue_id),
    bestEffort(() => lookups.currentUser(), undefined),
  ]);
  const { journals: newer, newest_journal_id } =
    issue === undefined ? conflict : journalsAfter(issue.journals ?? [], seen);
  const labels =
    issue === undefined
      ? undefined
      : labelsOf(issue, await resolveNames(rm, lookups, issue, newer));
  const entries =
    issue === undefined || labels === undefined
      ? []
      : newer.map((journal: Journal) => ({
          ...journalEntry(issue, journal, labels, journalUri(issue_id, journal.id)),
          ...(me !== undefined && journal.user?.id === me.id && { own: true as const }),
        }));
  const build = (count: number) => {
    const shown = entries.slice(0, count);
    const omitted = newer.length - shown.length;
    const after = shown.at(-1)?.id ?? seen;
    const message = [
      `Nothing was written to issue ${issue_id}.`,
      reason === "journal_unknown"
        ? `seen_journal_id ${seen} names no journal of this issue that this key can see, so it counts as stale.`
        : "",
      newer.length > 0
        ? `It has ${newer.length} journal${newer.length === 1 ? "" : "s"} newer than ${seen}.`
        : "",
      newer.length === 0
        ? ""
        : issue === undefined
          ? `Reading them failed; issue_context with journals_after ${seen} returns them.`
          : omitted > 0
            ? `journals lists ${shown.length}; issue_context with journals_after ${after} returns the other ${omitted}.`
            : "",
      newer.length > 0
        ? `Read them, decide again, and pass seen_journal_id ${newest_journal_id ?? 0} to write.`
        : `Read the journals with issue_context and pass the newest id you read, ${newest_journal_id ?? 0} now, as seen_journal_id.`,
    ]
      .filter((part) => part !== "")
      .join(" ");
    const data = {
      kind: "unseen_journals",
      reason,
      issue_id,
      seen_journal_id: seen,
      newest_journal_id,
      journals: shown,
      ...(omitted > 0 && { journals_omitted: omitted }),
    };
    return { message, data };
  };
  const fits = (count: number) => budget.size(build(count)) <= budget.bytes;
  const kept = fittingCount(budget, entries.length, build);
  const { message, data } = build(fits(kept) ? kept : 0);
  return new ToolError(message, data);
}
