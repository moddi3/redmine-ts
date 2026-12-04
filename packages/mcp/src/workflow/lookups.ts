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

export function createLookups(rm: Client): Lookups {
  const entries = new Map<string, { at: number; value: Promise<unknown> }>();
  const cached = <T>(key: string, load: () => Promise<T>): Promise<T> => {
    const hit = entries.get(key);
    if (hit !== undefined && Date.now() - hit.at < LOOKUP_TTL_MS) {
      return hit.value as Promise<T>;
    }
    const value = load();
    entries.set(key, { at: Date.now(), value });
    value.catch(() => {
      if (entries.get(key)?.value === value) {
        entries.delete(key);
      }
    });
    return value;
  };
  return {
    statuses: () => cached("statuses", () => rm.issueStatuses.list().all()),
    trackers: () => cached("trackers", () => rm.trackers.list().all()),
    priorities: () => cached("priorities", () => rm.enumerations.listIssuePriorities().all()),
    activities: () => cached("activities", () => rm.enumerations.listTimeEntryActivities().all()),
    currentUser: () => cached("currentUser", () => rm.users.current()),
    customFields: () => cached("customFields", () => rm.customFields.list().all()),
  };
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
