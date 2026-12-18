import type { Issue } from "../generated/schemas.ts";
import type { CallOptions } from "./config.ts";
import type { Dispatched, Engine } from "./engine.ts";
import { RedmineError } from "./errors.ts";
import type { Op } from "./op.ts";
import { invalidInput, isRecord } from "./util.ts";
import type { RawRecord } from "./raw.ts";

/** One journal of an issue read with `include=journals`. */
export type Journal = NonNullable<Issue["journals"]>[number];

/**
 * What the caller saw of an issue's history: the id of the newest journal it read, or 0 for none. An update
 * that carries it reads the issue's journals first and refuses with kind "conflict" when they moved on.
 */
export interface JournalProof {
  last_journal_id: number;
}

export type JournalRefusal = "journals_since" | "journal_unknown";

export interface JournalsAfter<J> {
  /**
   * Why a write that names `lastJournalId` must not go ahead, or `null` when it may: "journals_since" when a
   * journal has a higher id, "journal_unknown" when `lastJournalId` is not 0 and names none of the journals.
   */
  readonly refusal: JournalRefusal | null;
  /** The journals with an id above `lastJournalId`, ascending by id. */
  readonly journals: ReadonlyArray<J>;
  readonly newest_journal_id: number | null;
}

/**
 * Compares the journals of one read, in any order, with the id of the newest journal the caller saw. Journal
 * ids come from one sequence shared by every issue, with gaps, and a user who reads comments newest first gets
 * them reversed, so it compares ids, never positions. Throws kind "invalid_input" when `lastJournalId` is not
 * a whole number of 0 or more.
 */
export function journalsAfter<J extends { readonly id: number }>(
  journals: ReadonlyArray<J>,
  lastJournalId: number,
): JournalsAfter<J> {
  if (!isJournalId(lastJournalId)) {
    throw invalidInput(`lastJournalId ${NOT_AN_ID}`);
  }
  const newer = journals.filter((j) => j.id > lastJournalId).toSorted((a, b) => a.id - b.id);
  const newest = journals.reduce<number | null>(
    (top, j) => (top === null || j.id > top ? j.id : top),
    null,
  );
  const refusal =
    newer.length > 0
      ? "journals_since"
      : lastJournalId !== 0 && !journals.some((j) => j.id === lastJournalId)
        ? "journal_unknown"
        : null;
  return { refusal, journals: newer, newest_journal_id: newest };
}

const NOT_AN_ID = "must be the id of a journal, a whole number of 0 or more";

function isJournalId(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

/** Reads the proof under `key`, refusing with kind "invalid_input" anything but `{ last_journal_id }`. */
export function readProof(value: unknown, key: string, op: string): number {
  if (!isRecord(value)) {
    throw invalidInput(`${key} must be an object like { last_journal_id: 0 }`, op);
  }
  const extra = Object.keys(value).find((name) => name !== "last_journal_id");
  if (extra !== undefined) {
    throw invalidInput(`${key} takes only last_journal_id, not ${extra}`, op);
  }
  const id = value.last_journal_id;
  if (typeof id !== "number" || !isJournalId(id)) {
    throw invalidInput(`${key}.last_journal_id ${NOT_AN_ID}`, op);
  }
  return id;
}

/**
 * Refuses with kind "conflict" when an issue read with `include=journals` has journals the proof did not
 * see. `journals` stays off the enumerable properties, so a logger that copies the error leaves notes out.
 */
export function checkJournals(
  issue: unknown,
  { issue_id, last_journal_id }: { issue_id: number; last_journal_id: number },
  op: string,
  read: string,
): void {
  if (!isRecord(issue) || !Array.isArray(issue.journals)) {
    throw new RedmineError(
      {
        kind: "protocol",
        reason: "bad_json",
        hint: "the issue read with include=journals carries no journals array",
      },
      { op: read },
    );
  }
  const journals = issue.journals as ReadonlyArray<Journal>;
  const verdict = journalsAfter(journals, last_journal_id);
  if (verdict.refusal === null) {
    return;
  }
  const data = {
    kind: "conflict" as const,
    reason: verdict.refusal,
    issue_id,
    last_journal_id,
    newest_journal_id: verdict.newest_journal_id,
    journals: verdict.journals,
  };
  Object.defineProperty(data, "journals", { enumerable: false });
  throw new RedmineError(data, { op });
}

type Sent = Dispatched | Promise<Awaited<Dispatched>>;

/** A call that runs `before`, when given, after its local checks and before it sends the write. */
type CheckedCall = (
  op: Op,
  input: unknown,
  options: CallOptions,
  before?: () => Promise<void>,
) => Sent;

/**
 * Wraps `send` for operations whose descriptor names a `journalProof` input key. With a proof in the input, it
 * strips the key and has `send` read the issue's journals once its local checks pass, before it writes.
 */
export function createJournalCheck(
  engine: Engine,
  get: Op<string, { issue_id: number; include?: ReadonlyArray<string> }, Promise<unknown>>,
  send: CheckedCall,
): (op: Op, input: unknown, options: CallOptions) => Sent {
  const guarded = async (op: Op, input: RawRecord, key: string, options: CallOptions) => {
    engine.assertAllowed(op);
    const { [key]: proof, ...rest } = input;
    const last_journal_id = readProof(proof, key, op.id);
    return await send(op, rest, options, async () => {
      // The write's own plan has checked issue_id by now.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      const issue_id = rest.issue_id as number;
      const issue = await engine.call(get, { issue_id, include: ["journals"] }, options);
      checkJournals(issue, { issue_id, last_journal_id }, op.id, get.id);
    });
  };
  return (op, input, options) => {
    const key = op.journalProof;
    return key === undefined || !isRecord(input) || input[key] === undefined
      ? send(op, input, options)
      : guarded(op, input, key, options);
  };
}
