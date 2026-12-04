import { RedmineError } from "@redmine-ts/sdk";
import type {
  CustomField,
  IssuePriority,
  IssueStatus,
  Membership,
  Tracker,
  TimeEntryActivity,
  User,
} from "@redmine-ts/sdk";
import type { Client } from "../tools.ts";

export const LOOKUP_TTL_MS: number = 5 * 60_000;

export interface Lookups {
  statuses(): Promise<ReadonlyArray<IssueStatus>>;
  trackers(): Promise<ReadonlyArray<Tracker>>;
  priorities(): Promise<ReadonlyArray<IssuePriority>>;
  activities(): Promise<ReadonlyArray<TimeEntryActivity>>;
  currentUser(): Promise<User>;
  /** Redmine answers 403 unless the key is an admin's. */
  customFields(): Promise<ReadonlyArray<CustomField>>;
}

/**
 * Lookups cached for LOOKUP_TTL_MS and shared by every call, each call waiting with its own signal.
 * A lookup's request stops only when every call that waits for it is cancelled.
 */
export function createLookups(rm: Client): (signal?: AbortSignal) => Lookups {
  const load = {
    statuses: cached(rm, (client) => client.issueStatuses.list().all()),
    trackers: cached(rm, (client) => client.trackers.list().all()),
    priorities: cached(rm, (client) => client.enumerations.listIssuePriorities().all()),
    activities: cached(rm, (client) => client.enumerations.listTimeEntryActivities().all()),
    currentUser: cached(rm, (client) => client.users.current()),
    customFields: cached(rm, (client) => client.customFields.list().all()),
  };
  return (signal) => ({
    statuses: () => load.statuses(signal),
    trackers: () => load.trackers(signal),
    priorities: () => load.priorities(signal),
    activities: () => load.activities(signal),
    currentUser: () => load.currentUser(signal),
    customFields: () => load.customFields(signal),
  });
}

export const MAX_MEMBERS = 500;

export const MEMBER_PAGE_SIZE = 100;

export interface MembersRead {
  members: Array<Membership>;
  more: boolean;
  total: number;
}

export async function projectMembers(
  rm: Client,
  project_id: number | string,
): Promise<MembersRead> {
  const { failure, ...read } = await membersUntilFailure(rm, project_id);
  if (failure !== undefined) {
    throw failure;
  }
  return read;
}

export async function membersUntilFailure(
  rm: Client,
  project_id: number | string,
): Promise<MembersRead & { failure?: RedmineError }> {
  const members: Array<Membership> = [];
  try {
    for await (const page of rm.memberships
      .list({ project_id, pageSize: MEMBER_PAGE_SIZE })
      .pages()) {
      members.push(...page.items);
      if (members.length >= MAX_MEMBERS) {
        const total = Math.max(members.length, page.total_count ?? 0);
        return { members: members.slice(0, MAX_MEMBERS), more: total > MAX_MEMBERS, total };
      }
    }
  } catch (error) {
    if (!(error instanceof RedmineError)) {
      throw error;
    }
    return { members, more: false, total: members.length, failure: error };
  }
  return { members, more: false, total: members.length };
}

interface Entry<T> {
  readonly at: number;
  readonly value: Promise<T>;
  readonly stop: AbortController;
  waiting: number;
  settled: boolean;
}

function cached<T>(rm: Client, load: (client: Client) => Promise<T>) {
  let hit: Entry<T> | undefined;
  return (signal: AbortSignal | undefined): Promise<T> => {
    signal?.throwIfAborted();
    if (hit === undefined || hit.stop.signal.aborted || Date.now() - hit.at >= LOOKUP_TTL_MS) {
      const stop = new AbortController();
      const entry: Entry<T> = {
        at: Date.now(),
        value: load(rm.with({ signal: stop.signal })),
        stop,
        waiting: 0,
        settled: false,
      };
      hit = entry;
      entry.value.then(
        () => {
          entry.settled = true;
        },
        () => {
          entry.settled = true;
          if (hit === entry) {
            hit = undefined;
          }
        },
      );
    }
    if (hit.settled) {
      return hit.value;
    }
    hit.waiting += 1;
    return signal === undefined ? hit.value : waitFor(hit, signal);
  };
}

function waitFor<T>(entry: Entry<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const leave = () => {
      entry.waiting -= 1;
      if (entry.waiting === 0 && !entry.settled) {
        entry.stop.abort(signal.reason);
      }
      reject(signal.reason);
    };
    signal.addEventListener("abort", leave, { once: true });
    entry.value.finally(() => signal.removeEventListener("abort", leave)).then(resolve, reject);
  });
}
