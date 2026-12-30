// Generated from spec/redmine-openapi/*.yaml by `vp run gen`. Do not edit.

import type { BinarySource, Download, UploadEntry } from "../core/files.ts";
import type { Cond, ListInput, Listing } from "../core/listing.ts";
import type { Op } from "../core/op.ts";
import type {
  AddRelatedIssueInput,
  AddUserToGroupInput,
  AddWatcherInput,
  AddWatchersInput,
  ArchiveProjectInput,
  CloseProjectInput,
  CreateFileInput,
  CreateGroupInput,
  CreateIssueCategoryInput,
  CreateIssueInput,
  CreateIssueRelationInput,
  CreateMembershipInput,
  CreateNewsInput,
  CreateProjectInput,
  CreateTimeEntryInput,
  CreateUserInput,
  CreateVersionInput,
  DeleteAttachmentInput,
  DeleteGroupInput,
  DeleteIssueCategoryInput,
  DeleteIssueInput,
  DeleteIssueRelationInput,
  DeleteIssuesInput,
  DeleteMembershipInput,
  DeleteNewsInput,
  DeleteProjectInput,
  DeleteTimeEntriesInput,
  DeleteTimeEntryInput,
  DeleteUserInput,
  DeleteVersionInput,
  DeleteWikiPageInput,
  GetAttachmentInput,
  GetCurrentUserInput,
  GetCustomFieldsInput,
  GetDocumentCategoriesInput,
  GetFilesInput,
  GetGroupInput,
  GetGroupsInput,
  GetIssueCategoriesInput,
  GetIssueCategoryInput,
  GetIssueInput,
  GetIssuePrioritiesInput,
  GetIssueRelationInput,
  GetIssueRelationsInput,
  GetIssueStatusesInput,
  GetIssuesInput,
  GetMembershipInput,
  GetMembershipsInput,
  GetMyAccountInput,
  GetNewsInput,
  GetNewsListByProjectInput,
  GetNewsListInput,
  GetProjectInput,
  GetProjectsInput,
  GetQueriesInput,
  GetRoleInput,
  GetRolesInput,
  GetSearchByProjectInput,
  GetSearchInput,
  GetTimeEntriesInput,
  GetTimeEntryActivitiesInput,
  GetTimeEntryInput,
  GetTrackersInput,
  GetUserInput,
  GetUsersInput,
  GetVersionInput,
  GetVersionsByProjectInput,
  GetWikiPageByVersionInput,
  GetWikiPageInput,
  GetWikiPagesInput,
  GetWikiStartPageInput,
  RemoveRelatedIssueInput,
  RemoveUserFromGroupInput,
  RemoveUsersFromGroupInput,
  RemoveWatcherFromResourcesInput,
  RemoveWatcherInput,
  ReopenProjectInput,
  UnarchiveProjectInput,
  UpdateAttachmentInput,
  UpdateGroupInput,
  UpdateIssueCategoryInput,
  UpdateIssueInput,
  UpdateJournalInput,
  UpdateMembershipInput,
  UpdateMyAccountInput,
  UpdateNewsInput,
  UpdateProjectInput,
  UpdateTimeEntryInput,
  UpdateUserInput,
  UpdateVersionInput,
  UpdateWikiPageInput,
} from "./inputs.ts";
import type {
  Attachment,
  CustomField,
  CustomFieldValues,
  CustomFields,
  DocumentCategory,
  File,
  Group,
  GroupSummary,
  IdName,
  Issue,
  IssueCategory,
  IssuePriority,
  IssueRelation,
  IssueStatus,
  IssueSummary,
  Membership,
  MyAccount,
  News,
  NewsSummary,
  Pref,
  Project,
  ProjectSummary,
  Query,
  Role,
  Search,
  TimeEntry,
  TimeEntryActivity,
  Tracker,
  User,
  UserSummary,
  Version,
  VersionSummary,
  WikiPage,
  WikiPageSummary,
} from "./schemas.ts";

export interface UpdateIssueViaPatchInput {
  issue_id: number;
  project_id?: number | string;
  tracker_id?: number;
  status_id?: number;
  priority_id?: number;
  subject?: string;
  description?: string | null;
  start_date?: string | null;
  due_date?: string | null;
  done_ratio?: number;
  category_id?: number | null;
  fixed_version_id?: number | null;
  /**
   * Assignee ID. Use `me` to assign the issue to the current user. Send `null` or an empty string to clear the assignee.
   */
  assigned_to_id?: number | null | "me" | "";
  /**
   * Parent issue ID. Requires the Manage subtasks permission.
   */
  parent_issue_id?: number | null;
  custom_fields?: CustomFields;
  custom_field_values?: CustomFieldValues;
  /**
   * Requires the Set issues public or private permission, or Set own issues public or private when the current user is the author.
   */
  is_private?: boolean;
  /**
   * Duration as decimal hours or a string such as `1:30`, `1h30` or `90m`. Responses return numeric hours.
   */
  estimated_hours?: number | null | string;
  notes?: string;
  /**
   * Mark the notes as private. Requires the Set notes as private permission. Private notes are visible to their author and users with the View private notes permission.
   */
  private_notes?: boolean;
  /**
   * IDs of existing attachments to remove from this issue.
   */
  deleted_attachment_ids?: Array<number>;
  /**
   * Files to attach, in order. An entry is an UploadRef from `attachments.upload`, or
   * `{ file, filename, content_type?, description? }`, which the call uploads first, one file at a time.
   * After a failure, `RedmineError.uploads` holds the entries to retry with.
   */
  uploads?: Array<UploadEntry>;
}

export type GetIssuesByProjectInclude = "attachments" | "relations";

/**
 * Filters keyed by Redmine filter name. A value or an array means equals any of them. An object with one operator picks another comparison: {not: value or array}, {gte: value}, {lte: value}, {between: [from, to]}, {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value. Every filter also takes {raw: "..."} in Redmine's own syntax, such as a relative date. Dates are YYYY-MM-DD. Timestamps are UTC to the second, such as 2026-10-31T08:00:00Z. A lower bound on a time also matches the second before it.
 */
export interface GetIssuesByProjectWhere {
  /**
   * Filter by issue ID.
   * Value: id.
   * Accepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value`
   * Operators: `=` (default), `>=`, `<=`, `><` (between, pipe-separated), `*` (any), `!*` (none)
   * For equality, separate multiple IDs with commas.
   * Examples: `1`, `1,2`, `>=100`, `><1|100`
   */
  issue_id?: Cond<string | number, "range" | "presence">;
  /**
   * Filter by subproject.
   * Value: id.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal), `*` (any), `!*` (none)
   * Examples: `1|2`, `*`, `!*`
   * Available only for a project with subprojects.
   */
  subproject_id?: Cond<string | number, "not" | "presence">;
  /**
   * Filter by tracker.
   * Value: id.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal), `ev` (has ever been), `!ev` (has never been), `cf` (changed from)
   * Examples: `1|2`, `!3`
   */
  tracker_id?: Cond<string | number, "not">;
  /**
   * Filter by issue status.
   * Value: id, `open`, `closed`, `any` alone.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `o` (open), `=` (default), `!` (not equal), `c` (closed), `*` (any), `ev` (has ever been), `!ev` (has never been), `cf` (changed from)
   * Examples: `o`, `1|2`, `c`, `!3`
   */
  status_id?: Cond<string | number, "not" | "presence">;
  /**
   * Filter by priority.
   * Value: id.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal), `ev` (has ever been), `!ev` (has never been), `cf` (changed from)
   * Examples: `1|2`, `!3`
   */
  priority_id?: Cond<string | number, "not">;
  /**
   * Filter by assignee.
   * Value: id, `me` for current user and their groups.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal), `*` (any), `!*` (none), `ev` (has ever been), `!ev` (has never been), `cf` (changed from)
   * Special values: `me` (current user and their groups)
   * Examples: `1`, `me`, `!*`, `!me`
   */
  assigned_to_id?: Cond<string | number, "not" | "presence">;
  /**
   * Filter by author.
   * Value: id, `me` for current user.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal)
   * Special values: `me` (current user)
   * Examples: `1`, `me`, `!me`
   */
  author_id?: Cond<string | number, "not">;
  /**
   * Filter by author's group.
   * Value: group id.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal)
   * Examples: `1|2`
   */
  "author.group"?: Cond<string | number, "not">;
  /**
   * Filter by the author's project role.
   * Value: role id.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (any listed role, default), `!` (none of the listed roles)
   * Examples: `1|2`
   */
  "author.role"?: Cond<string | number, "not">;
  /**
   * Filter by assignee's group membership.
   * Value: group id.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal), `*` (any), `!*` (none)
   * Examples: `1`, `*`
   */
  member_of_group?: Cond<string | number, "not" | "presence">;
  /**
   * Filter by the assignee's project role.
   * Value: role id.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (any listed role, default), `!` (none of the listed roles), `*` (project member), `!*` (no project membership)
   * Unassigned issues match `!` and `!*`.
   * Examples: `1`, `*`
   */
  assigned_to_role?: Cond<string | number, "not" | "presence">;
  /**
   * Filter by target version.
   * Value: id.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal), `*` (any), `!*` (none), `ev` (has ever been), `!ev` (has never been), `cf` (changed from)
   * Examples: `1|2`, `!*`
   */
  fixed_version_id?: Cond<string | number, "not" | "presence">;
  /**
   * Filter by target version's due date.
   * Value: date.
   * Accepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `<operator>[value]`
   * Operators: `=` (on date), `>=` (on or after), `<=` (on or before), `><` (between, pipe-separated), `t` (today), `ld` (yesterday), `nd` (tomorrow), `w` (this week), `lw` (last week), `l2w` (last 2 weeks), `nw` (next week), `m` (this month), `lm` (last month), `nm` (next month), `y` (this year), `t-` (n days ago), `>t-` (on or after n days ago), `<t-` (on or before n days ago), `><t-` (from n days ago through today), `t+` (in n days), `>t+` (on or after n days from now), `<t+` (on or before n days from now), `><t+` (from today through n days from now), `*` (any), `!*` (none)
   * Examples: `>=2024-01-01`, `t`, `>t-7`
   */
  "fixed_version.due_date"?: Cond<string | number, "range" | "presence">;
  /**
   * Filter by target version's status.
   * Value: `open`, `locked`, `closed`.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal)
   * Values: `open`, `locked`, `closed`
   * Examples: `open`, `open|locked`, `!closed`
   */
  "fixed_version.status"?: Cond<string | number, "not">;
  /**
   * Filter by category.
   * Value: id.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal), `*` (any), `!*` (none), `ev` (has ever been), `!ev` (has never been), `cf` (changed from)
   * Examples: `1|2`, `!*`
   * Available only in a project context.
   */
  category_id?: Cond<string | number, "not" | "presence">;
  /**
   * Filter by parent issue.
   * Value: id, {contains: id} for a parent at any depth.
   * Accepts a value, an array meaning any of them, or one of {contains: id}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value`
   * Operators: `=` (has the specified parent, default), `~` (is a descendant of the specified issue), `*` (any parent), `!*` (no parent)
   * For `=` and `~`, separate multiple IDs with commas.
   * Examples: `123`, `123,456`, `~123,456`, `*`, `!*`
   */
  parent_id?: Cond<string | number, "presence" | "contains">;
  /**
   * Filter by child issue.
   * Value: id, {contains: id} for a child at any depth.
   * Accepts a value, an array meaning any of them, or one of {contains: id}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value`
   * Operators: `=` (has the specified child, default), `~` (is an ancestor of the specified issue), `*` (any child), `!*` (no children)
   * For `=`, separate multiple IDs with commas. For `~`, use one ID.
   * Examples: `123`, `123,456`, `~123`, `*`, `!*`
   */
  child_id?: Cond<string | number, "presence" | "contains">;
  /**
   * Filter by subject.
   * Value: text.
   * Accepts a value, an array meaning any of them, or one of {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value`
   * For exact matching, omit the operator and separate multiple values with pipes (`|`). Redmine treats a leading `=` as text.
   * Operators: `~` (contains), `!~` (not contains), `*~` (contains any word), `^` (starts with), `$` (ends with), `*` (any), `!*` (none)
   * Examples: `~keyword`, `^prefix`
   */
  subject?: Cond<string | number, "text" | "presence">;
  /**
   * Filter by description.
   * Value: text.
   * Accepts a value, an array meaning any of them, or one of {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value`
   * For exact matching, omit the operator and separate multiple values with pipes (`|`). Redmine treats a leading `=` as text.
   * Operators: `~` (contains), `!~` (not contains), `*~` (contains any word), `^` (starts with), `$` (ends with), `*` (any), `!*` (none)
   * Examples: `~keyword`, `!~excluded`
   */
  description?: Cond<string | number, "text" | "presence">;
  /**
   * Filter by journal notes.
   * Value: text.
   * Accepts a value, an array meaning any of them, or one of {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value`
   * For exact matching, omit the operator and separate multiple values with pipes (`|`). Redmine treats a leading `=` as text.
   * Operators: `~` (contains), `!~` (not contains), `*~` (contains any word), `^` (starts with), `$` (ends with), `*` (any), `!*` (none)
   * Examples: `~keyword`
   */
  notes?: Cond<string | number, "text" | "presence">;
  /**
   * Filter by creation date or timestamp.
   * Value: date.
   * Accepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `<operator>[value]`
   * Operators: `=` (on date), `>=` (on or after), `<=` (on or before), `><` (between, pipe-separated), `t` (today), `ld` (yesterday), `w` (this week), `lw` (last week), `l2w` (last 2 weeks), `m` (this month), `lm` (last month), `y` (this year), `t-` (n days ago), `>t-` (on or after n days ago), `<t-` (on or before n days ago), `><t-` (from n days ago through today), `*` (any), `!*` (none)
   * Timestamp filters with a lower bound may also return issues from the preceding second.
   * Examples: `>=2024-01-01`, `>=2024-01-01T08:00:00Z`, `t`, `>t-7`, `lm`
   */
  created_on?: Cond<string | number, "range" | "presence">;
  /**
   * Filter by last updated date or timestamp.
   * Value: date.
   * Accepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `<operator>[value]`
   * Operators: `=` (on date), `>=` (on or after), `<=` (on or before), `><` (between, pipe-separated), `t` (today), `ld` (yesterday), `w` (this week), `lw` (last week), `l2w` (last 2 weeks), `m` (this month), `lm` (last month), `y` (this year), `t-` (n days ago), `>t-` (on or after n days ago), `<t-` (on or before n days ago), `><t-` (from n days ago through today), `*` (any), `!*` (none)
   * Timestamp filters with a lower bound may also return issues from the preceding second.
   * Examples: `>=2024-01-01`, `>=2024-01-01T08:00:00Z`, `t`, `>t-7`, `lm`
   * For this field, `*` means updated after creation and `!*` means never updated after creation.
   */
  updated_on?: Cond<string | number, "range" | "presence">;
  /**
   * Filter by closed date or timestamp.
   * Value: date.
   * Accepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `<operator>[value]`
   * Operators: `=` (on date), `>=` (on or after), `<=` (on or before), `><` (between, pipe-separated), `t` (today), `ld` (yesterday), `w` (this week), `lw` (last week), `l2w` (last 2 weeks), `m` (this month), `lm` (last month), `y` (this year), `t-` (n days ago), `>t-` (on or after n days ago), `<t-` (on or before n days ago), `><t-` (from n days ago through today), `*` (any), `!*` (none)
   * Timestamp filters with a lower bound may also return issues from the preceding second.
   * Examples: `>=2024-01-01`, `>=2024-01-01T08:00:00Z`, `t`, `>t-7`, `lm`
   */
  closed_on?: Cond<string | number, "range" | "presence">;
  /**
   * Filter by start date.
   * Value: date.
   * Accepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `<operator>[value]`
   * Operators: `=` (on date), `>=` (on or after), `<=` (on or before), `><` (between, pipe-separated), `t` (today), `ld` (yesterday), `nd` (tomorrow), `w` (this week), `lw` (last week), `l2w` (last 2 weeks), `nw` (next week), `m` (this month), `lm` (last month), `nm` (next month), `y` (this year), `t-` (n days ago), `>t-` (on or after n days ago), `<t-` (on or before n days ago), `><t-` (from n days ago through today), `t+` (in n days), `>t+` (on or after n days from now), `<t+` (on or before n days from now), `><t+` (from today through n days from now), `*` (any), `!*` (none)
   * Examples: `>=2024-01-01`, `t`, `>t-7`
   */
  start_date?: Cond<string | number, "range" | "presence">;
  /**
   * Filter by due date.
   * Value: date.
   * Accepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `<operator>[value]`
   * Operators: `=` (on date), `>=` (on or after), `<=` (on or before), `><` (between, pipe-separated), `t` (today), `ld` (yesterday), `nd` (tomorrow), `w` (this week), `lw` (last week), `l2w` (last 2 weeks), `nw` (next week), `m` (this month), `lm` (last month), `nm` (next month), `y` (this year), `t-` (n days ago), `>t-` (on or after n days ago), `<t-` (on or before n days ago), `><t-` (from n days ago through today), `t+` (in n days), `>t+` (on or after n days from now), `<t+` (on or before n days from now), `><t+` (from today through n days from now), `*` (any), `!*` (none)
   * Examples: `>=2024-01-01`, `t`, `>t-7`
   */
  due_date?: Cond<string | number, "range" | "presence">;
  /**
   * Filter by estimated hours.
   * Value: number.
   * Accepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value`
   * Operators: `=` (default), `>=`, `<=`, `><` (between, pipe-separated), `*` (any), `!*` (none)
   * Values can be decimal hours (`1.5`), hours and minutes (`1:30` or `1h30`), or minutes (`90m`).
   * Examples: `>=5`, `><1:30|2:30`, `!*`
   */
  estimated_hours?: Cond<string | number, "range" | "presence">;
  /**
   * Filter by total spent time.
   * Value: number.
   * Accepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value`
   * Operators: `=` (default), `>=`, `<=`, `><` (between, pipe-separated), `*` (any), `!*` (none)
   * Values can be decimal hours (`1.5`), hours and minutes (`1:30` or `1h30`), or minutes (`90m`).
   * Examples: `>=5`, `><1:30|2:30`, `!*`
   * Requires permission to view spent time.
   */
  spent_time?: Cond<string | number, "range" | "presence">;
  /**
   * Filter by done ratio (percentage).
   * Value: number.
   * Accepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value`
   * Operators: `=` (default), `>=`, `<=`, `><` (between, pipe-separated), `*` (any), `!*` (none)
   * For equality, separate multiple percentages with commas.
   * Examples: `30,40`, `>=50`, `><0|99`, `100`
   */
  done_ratio?: Cond<string | number, "range" | "presence">;
  /**
   * Filter by private flag.
   * Value: `1` for private, `0` for not private.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value`
   * Operators: `=` (default), `!` (not equal)
   * Values: `1` (private), `0` (not private)
   * Examples: `1`, `0`
   * Available only when the current user can view private issues.
   */
  is_private?: Cond<string | number, "not">;
  /**
   * Filter by attachment filename.
   * Value: text.
   * Accepts a value, an array meaning any of them, or one of {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `<operator>value`
   * Operators: `~` (contains), `!~` (not contains), `*~` (contains any word), `^` (starts with), `$` (ends with), `*` (any), `!*` (none)
   * Examples: `~report`, `$.pdf`
   */
  attachment?: Cond<string | number, "text" | "presence">;
  /**
   * Filter by attachment description.
   * Value: text.
   * Accepts a value, an array meaning any of them, or one of {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `<operator>value`
   * Operators: `~` (contains), `!~` (not contains), `*~` (contains any word), `^` (starts with), `$` (ends with), `*` (any), `!*` (none)
   * Examples: `~screenshot`
   */
  attachment_description?: Cond<string | number, "text" | "presence">;
  /**
   * Filter by watcher.
   * Value: id, `me` for current user and their groups.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal)
   * Special values: `me` (current user and their groups)
   * Examples: `1`, `me`, `!me`
   * Available only to logged-in users.
   */
  watcher_id?: Cond<string | number, "not">;
  /**
   * Filter by user who updated the issue.
   * Value: id, `me` for current user.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal)
   * Special values: `me` (current user)
   * Examples: `1`, `me`
   */
  updated_by?: Cond<string | number, "not">;
  /**
   * Filter by user who last updated the issue.
   * Value: id, `me` for current user.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal)
   * Special values: `me` (current user)
   * Examples: `1`, `me`
   */
  last_updated_by?: Cond<string | number, "not">;
  /**
   * Filter by project status. Redmine ignores this filter when the project in the path has no subprojects.
   * Value: `1` for active, `5` for closed.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal)
   * Values: `1` (active), `5` (closed)
   * Examples: `1`, `!5`
   */
  "project.status"?: Cond<string | number, "not">;
  /**
   * Filter by `relates to`.
   * Value: issue id.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Operators: `=` (default), `!`, `=p`, `=!p`, `!p`, `*o`, `!o`, `*`, `!*`
   * Relation filter expression.
   * For `=` (default) and `!`, provide comma-separated issue IDs; pipes do not form an equality list.
   * Use `=pPROJECT_ID` for a relation to an issue in that project, `=!pPROJECT_ID` for a relation to an issue outside that project, or `!pPROJECT_ID` for no relation to an issue in that project.
   * Use `*o` for a relation to an open issue, `!o` for no relation to an open issue, `*` for any relation, or `!*` for none.
   */
  relates?: Cond<string | number, "not" | "presence">;
  /**
   * Filter by `duplicates`.
   * Value: issue id.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Operators: `=` (default), `!`, `=p`, `=!p`, `!p`, `*o`, `!o`, `*`, `!*`
   * Relation filter expression.
   * For `=` (default) and `!`, provide comma-separated issue IDs; pipes do not form an equality list.
   * Use `=pPROJECT_ID` for a relation to an issue in that project, `=!pPROJECT_ID` for a relation to an issue outside that project, or `!pPROJECT_ID` for no relation to an issue in that project.
   * Use `*o` for a relation to an open issue, `!o` for no relation to an open issue, `*` for any relation, or `!*` for none.
   */
  duplicates?: Cond<string | number, "not" | "presence">;
  /**
   * Filter by `duplicated by`.
   * Value: issue id.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Operators: `=` (default), `!`, `=p`, `=!p`, `!p`, `*o`, `!o`, `*`, `!*`
   * Relation filter expression.
   * For `=` (default) and `!`, provide comma-separated issue IDs; pipes do not form an equality list.
   * Use `=pPROJECT_ID` for a relation to an issue in that project, `=!pPROJECT_ID` for a relation to an issue outside that project, or `!pPROJECT_ID` for no relation to an issue in that project.
   * Use `*o` for a relation to an open issue, `!o` for no relation to an open issue, `*` for any relation, or `!*` for none.
   */
  duplicated?: Cond<string | number, "not" | "presence">;
  /**
   * Filter by `blocks`.
   * Value: issue id.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Operators: `=` (default), `!`, `=p`, `=!p`, `!p`, `*o`, `!o`, `*`, `!*`
   * Relation filter expression.
   * For `=` (default) and `!`, provide comma-separated issue IDs; pipes do not form an equality list.
   * Use `=pPROJECT_ID` for a relation to an issue in that project, `=!pPROJECT_ID` for a relation to an issue outside that project, or `!pPROJECT_ID` for no relation to an issue in that project.
   * Use `*o` for a relation to an open issue, `!o` for no relation to an open issue, `*` for any relation, or `!*` for none.
   */
  blocks?: Cond<string | number, "not" | "presence">;
  /**
   * Filter by `blocked by`.
   * Value: issue id.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Operators: `=` (default), `!`, `=p`, `=!p`, `!p`, `*o`, `!o`, `*`, `!*`
   * Relation filter expression.
   * For `=` (default) and `!`, provide comma-separated issue IDs; pipes do not form an equality list.
   * Use `=pPROJECT_ID` for a relation to an issue in that project, `=!pPROJECT_ID` for a relation to an issue outside that project, or `!pPROJECT_ID` for no relation to an issue in that project.
   * Use `*o` for a relation to an open issue, `!o` for no relation to an open issue, `*` for any relation, or `!*` for none.
   */
  blocked?: Cond<string | number, "not" | "presence">;
  /**
   * Filter by `precedes`.
   * Value: issue id.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Operators: `=` (default), `!`, `=p`, `=!p`, `!p`, `*o`, `!o`, `*`, `!*`
   * Relation filter expression.
   * For `=` (default) and `!`, provide comma-separated issue IDs; pipes do not form an equality list.
   * Use `=pPROJECT_ID` for a relation to an issue in that project, `=!pPROJECT_ID` for a relation to an issue outside that project, or `!pPROJECT_ID` for no relation to an issue in that project.
   * Use `*o` for a relation to an open issue, `!o` for no relation to an open issue, `*` for any relation, or `!*` for none.
   */
  precedes?: Cond<string | number, "not" | "presence">;
  /**
   * Filter by `follows`.
   * Value: issue id.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Operators: `=` (default), `!`, `=p`, `=!p`, `!p`, `*o`, `!o`, `*`, `!*`
   * Relation filter expression.
   * For `=` (default) and `!`, provide comma-separated issue IDs; pipes do not form an equality list.
   * Use `=pPROJECT_ID` for a relation to an issue in that project, `=!pPROJECT_ID` for a relation to an issue outside that project, or `!pPROJECT_ID` for no relation to an issue in that project.
   * Use `*o` for a relation to an open issue, `!o` for no relation to an open issue, `*` for any relation, or `!*` for none.
   */
  follows?: Cond<string | number, "not" | "presence">;
  /**
   * Filter by `copied to`.
   * Value: issue id.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Operators: `=` (default), `!`, `=p`, `=!p`, `!p`, `*o`, `!o`, `*`, `!*`
   * Relation filter expression.
   * For `=` (default) and `!`, provide comma-separated issue IDs; pipes do not form an equality list.
   * Use `=pPROJECT_ID` for a relation to an issue in that project, `=!pPROJECT_ID` for a relation to an issue outside that project, or `!pPROJECT_ID` for no relation to an issue in that project.
   * Use `*o` for a relation to an open issue, `!o` for no relation to an open issue, `*` for any relation, or `!*` for none.
   */
  copied_to?: Cond<string | number, "not" | "presence">;
  /**
   * Filter by `copied from`.
   * Value: issue id.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Operators: `=` (default), `!`, `=p`, `=!p`, `!p`, `*o`, `!o`, `*`, `!*`
   * Relation filter expression.
   * For `=` (default) and `!`, provide comma-separated issue IDs; pipes do not form an equality list.
   * Use `=pPROJECT_ID` for a relation to an issue in that project, `=!pPROJECT_ID` for a relation to an issue outside that project, or `!pPROJECT_ID` for no relation to an issue in that project.
   * Use `*o` for a relation to an open issue, `!o` for no relation to an open issue, `*` for any relation, or `!*` for none.
   */
  copied_from?: Cond<string | number, "not" | "presence">;
  /**
   * Full-text search across all searchable fields.
   * Value: text.
   * Accepts a value, an array meaning any of them, or one of {contains: "text"}, {not_contains: "text"}, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `<operator>value`
   * Operators: `~` (contains all words), `*~` (contains any word), `!~` (not contains)
   * Examples: `~keyword`, `*~foo bar`
   */
  any_searchable?: Cond<string | number, "text">;
  /**
   * Custom field by id, such as `cf_12`. Its format decides the operators.
   * Value: per the field's format.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {gte: value}, {lte: value}, {between: [from, to]}, {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   */
  [field: `cf_${number}`]: Cond<string | number, "not" | "range" | "text" | "presence">;
}

export interface GetIssuesByProjectInput<
  I extends GetIssuesByProjectInclude = GetIssuesByProjectInclude,
> extends ListInput<GetIssuesByProjectWhere> {
  project_id: number | string;
  /**
   * List of associated data to include for each issue.
   * Values: `attachments` (file attachments), `relations` (issue relations)
   */
  include?: ReadonlyArray<I>;
  /**
   * ID of a saved query of this list type. Its filters and sort order apply, and `sort` overrides the order. Next to it, `where` must be empty, and the saved query runs inside `project_id`.
   */
  query_id?: number;
}

export type CreateIssueUnderProjectInclude = "attachments" | "watchers";

export interface CreateIssueUnderProjectInput<
  I extends CreateIssueUnderProjectInclude = CreateIssueUnderProjectInclude,
> {
  project_id: number | string;
  /**
   * List of issue associations to include in the 201 response.
   * Use `attachments` for the attached files. If the request repeats a token in `uploads`, Redmine can list the same attachment more than once in the response.
   * Use `watchers` for users watching the issue. This field requires the View watchers list permission.
   */
  include?: ReadonlyArray<I>;
  /**
   * ID of a visible issue to copy. The current user needs permission to copy issues.
   */
  copy_from?: number;
  /**
   * Link the new issue to its source with a copied relation. Used with `copy_from`.
   */
  link_copy?: 1;
  /**
   * Copy attachments from the source issue. Used with `copy_from`.
   */
  copy_attachments?: 1;
  /**
   * Copy visible subtasks from the source issue. Used with `copy_from`.
   */
  copy_subtasks?: 1;
  tracker_id?: number;
  status_id?: number;
  priority_id?: number;
  /**
   * Required when `copy_from` is omitted. During a copy, Redmine uses the source issue's subject if this field is omitted.
   */
  subject?: string;
  description?: string | null;
  start_date?: string | null;
  due_date?: string | null;
  done_ratio?: number;
  category_id?: number | null;
  fixed_version_id?: number | null;
  /**
   * Assignee ID. Use `me` to assign the issue to the current user.
   * If the new issue has no assignee, Redmine checks the category default before the project default and skips unassignable defaults.
   * When copying an issue, Redmine starts with the source assignee. Send `null` to clear that value and apply the default assignment rules.
   */
  assigned_to_id?: number | null | "me";
  /**
   * Parent issue ID. Requires the Manage subtasks permission.
   */
  parent_issue_id?: number | null;
  custom_fields?: CustomFields;
  custom_field_values?: CustomFieldValues;
  /**
   * IDs of users or regular groups to add as watchers. Requires the Add watchers permission.
   */
  watcher_user_ids?: Array<number>;
  /**
   * Requires the Set issues public or private permission, or Set own issues public or private when the current user is the author.
   */
  is_private?: boolean;
  /**
   * Duration as decimal hours or a string such as `1:30`, `1h30` or `90m`. Responses return numeric hours.
   */
  estimated_hours?: number | null | string;
  /**
   * Files to attach, in order. An entry is an UploadRef from `attachments.upload`, or
   * `{ file, filename, content_type?, description? }`, which the call uploads first, one file at a time.
   * After a failure, `RedmineError.uploads` holds the entries to retry with.
   */
  uploads?: Array<UploadEntry>;
}

export interface UpdateProjectViaPatchInput {
  project_id: number | string;
  /**
   * Redmine accepts this field but ignores changes to an existing project's identifier.
   */
  identifier?: string;
  name?: string;
  description?: string | null;
  homepage?: string | null;
  /**
   * Requires the Set project public or private permission.
   */
  is_public?: boolean;
  parent_id?: number | null;
  /**
   * Inherit members from the parent project. Applies to subprojects. The current user needs the Manage members permission for this project and must be able to view its existing parent.
   */
  inherit_members?: boolean;
  /**
   * Default assignee for new issues in this project. Set to null to clear.
   */
  default_assigned_to_id?: number | null;
  /**
   * Default target version for new issues in this project. Set to null to clear.
   */
  default_version_id?: number | null;
  /**
   * Default saved query for the project's issue list page. Set to null to clear.
   */
  default_issue_query_id?: number | null;
  /**
   * IDs of trackers available in this project.
   */
  tracker_ids?: Array<number>;
  /**
   * Enabled module names for this project.
   * Requires the Select project modules permission.
   * Values: `issue_tracking`, `time_tracking`, `news`, `documents`, `files`, `wiki`, `repository`, `boards`, `calendar`, `gantt`
   */
  enabled_module_names?: Array<string>;
  /**
   * IDs of issue custom fields enabled for this project. Custom fields with `is_for_all=true` are always available regardless of this setting.
   */
  issue_custom_field_ids?: Array<number>;
  custom_fields?: CustomFields;
  custom_field_values?: CustomFieldValues;
}

export interface ArchiveProjectViaPostInput {
  project_id: number | string;
}

export interface UnarchiveProjectViaPostInput {
  project_id: number | string;
}

export interface UpdateMembershipViaPatchInput {
  membership_id: number;
  /**
   * Replaces the roles that the current user can manage. Inherited roles are preserved. If the update leaves no roles, the membership is removed and the response is 422.
   */
  role_ids: Array<number>;
}

export interface CloseProjectViaPostInput {
  project_id: number | string;
}

export interface ReopenProjectViaPostInput {
  project_id: number | string;
}

export interface UpdateUserViaPatchInput {
  user_id: number;
  login?: string;
  admin?: boolean;
  password?: string;
  firstname?: string;
  lastname?: string;
  mail?: string;
  language?: string;
  /**
   * External authentication source ID (e.g., LDAP). When set, the user authenticates via the external source and the password field is ignored. Set to null for local authentication.
   */
  auth_source_id?: number | null;
  /**
   * Email notification preference.
   * Values: `all` (for any event on all projects), `selected` (for any event on selected projects only), `only_my_events` (only for things the user watches or is involved in), `only_assigned` (only for things assigned to the user), `only_owner` (only for things owned by the user), `only_my_watches` (only for issues the user watches), `none` (no events)
   * `only_my_watches` needs Redmine 7.0 or newer.
   */
  mail_notification?:
    | "all"
    | "selected"
    | "only_my_events"
    | "only_assigned"
    | "only_owner"
    | "only_my_watches"
    | "none";
  /**
   * Project IDs for which to receive email notifications. Only effective when mail_notification is set to `selected`.
   */
  notified_project_ids?: Array<number>;
  /**
   * Force the user to change their password at next login.
   */
  must_change_passwd?: boolean;
  /**
   * Generate a random password automatically. When true, the password field is ignored. Only effective for locally authenticated users (auth_source_id is null).
   */
  generate_password?: boolean;
  /**
   * User account status: `1` (active), `2` (registered), `3` (locked).
   */
  status?: number;
  custom_fields?: CustomFields;
  custom_field_values?: CustomFieldValues;
  /**
   * IDs of the groups the user should belong to. Requires an administrator. Replaces the user's current group memberships.
   */
  group_ids?: Array<number>;
  /**
   * Request an account-information email for an active user other than the current user. Account activation can separately trigger a notification. This option is not stored.
   */
  send_information?: boolean;
  pref?: Pref;
}

export interface UpdateTimeEntryViaPatchInput {
  time_entry_id: number;
  /**
   * Set to null to detach the entry from its issue, if the installation does not require an issue for time entries.
   */
  issue_id?: number | null;
  /**
   * Moving a time entry requires the Log spent time permission in the destination project. Redmine returns 422 if the current user can edit the entry but lacks this permission in the destination.
   */
  project_id?: number;
  spent_on?: string;
  /**
   * Duration as decimal hours or a string such as `1:30`, `1h30` or `90m`. Responses return numeric hours.
   */
  hours?: number | string;
  activity_id?: number;
  comments?: string | null;
  user_id?: number;
  custom_fields?: CustomFields;
  custom_field_values?: CustomFieldValues;
}

/**
 * Filters keyed by Redmine filter name. A value or an array means equals any of them. An object with one operator picks another comparison: {not: value or array}, {gte: value}, {lte: value}, {between: [from, to]}, {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value. Every filter also takes {raw: "..."} in Redmine's own syntax, such as a relative date. Dates are YYYY-MM-DD.
 */
export interface GetTimeEntriesByProjectWhere {
  /**
   * Filter by user.
   * Value: id, `me` for current user.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal), `*` (any), `!*` (none)
   * Special values: `me` (current user)
   * Examples: `1`, `me`, `!*`
   */
  user_id?: Cond<string | number, "not" | "presence">;
  /**
   * Filter by date spent.
   * Value: date.
   * Accepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value`
   * Operators: `=` (on date), `>=`, `<=`, `><` (between, pipe-separated), `>t-` (on or after n days ago), `<t-` (on or before n days ago), `><t-` (from n days ago through today), `t-` (n days ago), `t` (today), `ld` (yesterday), `w` (this week), `lw` (last week), `l2w` (last 2 weeks), `m` (this month), `lm` (last month), `y` (this year), `*` (any), `!*` (none)
   * Examples: `=2024-01-01`, `>=2024-01-01`, `><2024-01-01|2024-12-31`, `>t-7`, `t`, `lw`
   */
  spent_on?: Cond<string | number, "range" | "presence">;
  /**
   * Filter by subproject.
   * Value: id.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal), `*` (any), `!*` (selected project only)
   * Examples: `1|2`, `*`, `!*`
   * Available only for a project with subprojects.
   */
  subproject_id?: Cond<string | number, "not" | "presence">;
  /**
   * Filter by issue.
   * Value: id, {contains: id} for the issue and its subtasks.
   * Accepts a value, an array meaning any of them, or one of {contains: id}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]ID`
   * Operators: `=` (default, one exact issue ID), `~` (the issue and all its descendants), `*` (any issue), `!*` (no issue).
   * Examples: `1`, `~1`, `*`, `!*`.
   */
  issue_id?: Cond<string | number, "presence" | "contains">;
  /**
   * Filter by issue's tracker.
   * Value: id.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal)
   * Examples: `1|2`, `!3`
   */
  "issue.tracker_id"?: Cond<string | number, "not">;
  /**
   * Filter by issue's status.
   * Value: id.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal)
   * Examples: `1|2`, `!3`
   */
  "issue.status_id"?: Cond<string | number, "not">;
  /**
   * Filter by issue's target version.
   * Value: id.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal)
   * Examples: `1|2`, `!3`
   */
  "issue.fixed_version_id"?: Cond<string | number, "not">;
  /**
   * Filter by issue's parent.
   * Value: id, {contains: id} for a parent at any depth.
   * Accepts a value, an array meaning any of them, or one of {contains: id}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[,value2,...]`
   * Operators: `=` (immediate parent), `~` (ancestor at any depth, not the issue itself), `*` (any), `!*` (none)
   * Examples: `1`, `1,2`, `~1`, `*`, `!*`
   */
  "issue.parent_id"?: Cond<string | number, "presence" | "contains">;
  /**
   * Filter by the issue's category.
   * Value: id.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal), `*` (any), `!*` (none)
   * Examples: `1|2`, `!*`
   */
  "issue.category_id"?: Cond<string | number, "not" | "presence">;
  /**
   * Filter by issue's subject.
   * Value: text.
   * Accepts a value, an array meaning any of them, or one of {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value`
   * For exact matching, omit the operator and separate multiple values with pipes (`|`). Redmine treats a leading `=` as text.
   * Operators: `~` (contains), `*~` (contains any word), `!~` (does not contain), `^` (starts with), `$` (ends with), `*` (any), `!*` (none)
   * Examples: `~keyword`, `^prefix`, `$suffix`
   */
  "issue.subject"?: Cond<string | number, "text" | "presence">;
  /**
   * Filter by user's group.
   * Value: group id.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal), `*` (any), `!*` (none)
   * Examples: `1|2`, `*`
   */
  "user.group"?: Cond<string | number, "not" | "presence">;
  /**
   * Filter by the user's role in the time entry's project.
   * Value: role id.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (any listed role, default), `!` (none of the listed roles), `*` (project member), `!*` (no project membership)
   * Examples: `1|2`, `*`
   */
  "user.role"?: Cond<string | number, "not" | "presence">;
  /**
   * Filter by author.
   * Value: id, `me` for current user.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal), `*` (any), `!*` (none)
   * Special values: `me` (current user)
   * Examples: `1`, `me`, `!*`
   */
  author_id?: Cond<string | number, "not" | "presence">;
  /**
   * Filter by activity. A system-wide activity ID also matches its project-specific overrides. The `!` operator excludes both.
   * Value: id.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal)
   * Examples: `1|2`, `!3`
   */
  activity_id?: Cond<string | number, "not">;
  /**
   * Filter by project status. Redmine ignores this filter when the project in the path has no subprojects.
   * Value: `1` for active, `5` for closed.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal)
   * Values: `1` (active), `5` (closed)
   * Examples: `1`, `!5`
   */
  "project.status"?: Cond<string | number, "not">;
  /**
   * Filter by comments.
   * Value: text.
   * Accepts a value, an array meaning any of them, or one of {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value`
   * For exact matching, omit the operator and separate multiple values with pipes (`|`). Redmine treats a leading `=` as text.
   * Operators: `~` (contains), `*~` (contains any word), `!~` (does not contain), `^` (starts with), `$` (ends with), `*` (any), `!*` (none)
   * Examples: `~keyword`, `^prefix`
   */
  comments?: Cond<string | number, "text" | "presence">;
  /**
   * Filter by hours.
   * Value: number.
   * Accepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value`
   * Operators: `=` (default), `>=`, `<=`, `><` (between, pipe-separated), `*` (any), `!*` (none)
   * Values can be decimal hours (`1.5`), hours and minutes (`1:30` or `1h30`), or minutes (`90m`).
   * Examples: `=1:30`, `>=4`, `><1|8`
   */
  hours?: Cond<string | number, "range" | "presence">;
  /**
   * Custom field by id, such as `cf_12`. Its format decides the operators.
   * Value: per the field's format.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {gte: value}, {lte: value}, {between: [from, to]}, {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   */
  [field: `cf_${number}`]: Cond<string | number, "not" | "range" | "text" | "presence">;
}

export interface GetTimeEntriesByProjectInput extends ListInput<GetTimeEntriesByProjectWhere> {
  project_id: number | string;
  /**
   * Shortcut for `spent_on` filter. When used with `to`, filters as between (`>=from` and `<=to`). When used alone, filters as `>=from`.
   * Redmine ignores this parameter when `query_id` is supplied.
   * Format: `YYYY-MM-DD`
   */
  from?: string;
  /**
   * Shortcut for `spent_on` filter. When used with `from`, filters as between (`>=from` and `<=to`). When used alone, filters as `<=to`.
   * Redmine ignores this parameter when `query_id` is supplied.
   * Format: `YYYY-MM-DD`
   */
  to?: string;
  /**
   * ID of a saved query of this list type. Its filters and sort order apply, and `sort` overrides the order. Next to it, `where` must be empty, the saved query runs inside `project_id`, and the client refuses `from` and `to`, which Redmine ignores.
   */
  query_id?: number;
}

export interface CreateTimeEntryUnderProjectInput {
  project_id: number | string;
  /**
   * When `issue_id` is supplied, Redmine records time in the issue's project, even if the URL names a different project. An entry without an issue uses the project in the URL.
   */
  issue_id?: number;
  spent_on?: string;
  /**
   * Duration as decimal hours or a string such as `1:30`, `1h30` or `90m`. Responses return numeric hours.
   */
  hours: number | string;
  activity_id?: number;
  comments?: string | null;
  user_id?: number;
  custom_fields?: CustomFields;
  custom_field_values?: CustomFieldValues;
}

export interface CreateTimeEntryUnderIssueInput {
  issue_id: number;
  /**
   * If supplied, this ID must identify the project that contains the issue in the URL.
   */
  project_id?: number;
  spent_on?: string;
  /**
   * Duration as decimal hours or a string such as `1:30`, `1h30` or `90m`. Responses return numeric hours.
   */
  hours: number | string;
  activity_id?: number;
  comments?: string | null;
  user_id?: number;
  custom_fields?: CustomFields;
  custom_field_values?: CustomFieldValues;
}

export interface UpdateNewsViaPatchInput {
  news_id: number;
  title?: string;
  summary?: string | null;
  description?: string;
  /**
   * Files to attach, in order. An entry is an UploadRef from `attachments.upload`, or
   * `{ file, filename, content_type?, description? }`, which the call uploads first, one file at a time.
   * After a failure, `RedmineError.uploads` holds the entries to retry with.
   */
  uploads?: Array<UploadEntry>;
}

export interface UpdateVersionViaPatchInput {
  version_id: number;
  name?: string;
  status?: "open" | "locked" | "closed";
  /**
   * Version sharing scope.
   * Values: `none` (not shared), `descendants` (with subprojects), `hierarchy` (with ancestors and descendants), `tree` (with entire project tree), `system` (with all projects)
   * `system` requires an administrator. `hierarchy` and `tree` require permission to manage versions in the root project.
   */
  sharing?: "none" | "descendants" | "hierarchy" | "tree" | "system";
  due_date?: string | null;
  description?: string | null;
  /**
   * Title of a wiki page to associate with this version. Set to null to clear.
   */
  wiki_page_title?: string | null;
  /**
   * Set to true to make this the default target version for new issues in the project.
   */
  default_project_version?: boolean;
  custom_fields?: CustomFields;
  custom_field_values?: CustomFieldValues;
}

export type UpdateWikiPageViaPatchInclude = "attachments";

export interface UpdateWikiPageViaPatchInput<
  I extends UpdateWikiPageViaPatchInclude = UpdateWikiPageViaPatchInclude,
> {
  project_id: number | string;
  wiki_page_title: string;
  /**
   * Use `attachments` to include attached files in the 201 response when creating a wiki page.
   */
  include?: ReadonlyArray<I>;
  text: string;
  comments?: string;
  /**
   * Content version for optimistic locking. When `text` changes, a supplied version that differs from the current content version causes a 409 Conflict response. Unchanged text does not cause a version conflict.
   */
  version?: number;
  /**
   * Title of the parent wiki page. Send an empty string to remove the parent, or omit this field to keep the current parent. Changing the parent of an existing page requires the `rename_wiki_pages` permission.
   */
  parent_title?: string;
  /**
   * New title for the page (rename). Requires the rename_wiki_pages permission.
   */
  title?: string;
  /**
   * When a page is renamed using `title`, this parameter controls whether the old title redirects to the new one. Only the string `"0"` disables the redirect; all other values, including the boolean `false`, leave it enabled.
   */
  redirect_existing_links?: "0" | "1";
  /**
   * Set to `true` to make this page the wiki start page. When renaming the current start page, Redmine updates the configured start-page title if this parameter is omitted. Setting it to `false` preserves the previous title. Requires the `manage_wiki` permission.
   */
  is_start_page?: boolean;
  /**
   * IDs of existing attachments to remove from this wiki page. Redmine ignores this field if the current user lacks the Delete attachments permission for the wiki.
   */
  deleted_attachment_ids?: Array<number>;
  /**
   * Files to attach, in order. An entry is an UploadRef from `attachments.upload`, or
   * `{ file, filename, content_type?, description? }`, which the call uploads first, one file at a time.
   * After a failure, `RedmineError.uploads` holds the entries to retry with.
   */
  uploads?: Array<UploadEntry>;
}

export interface UpdateAttachmentViaPutInput {
  attachment_id: number;
  filename?: string;
  content_type?: string;
  description?: string;
}

export interface DownloadAttachmentFileInput {
  attachment_id: number;
  filename: string;
}

export interface DownloadThumbnailInput {
  attachment_id: number;
  /**
   * Desired thumbnail size in pixels (max 800). Rounded up to the nearest 50px increment.
   * If not specified, the configured default thumbnail size is used.
   */
  size?: number;
}

export interface UpdateIssueCategoryViaPatchInput {
  issue_category_id: number;
  name?: string;
  assigned_to_id?: number;
}

export interface UpdateGroupViaPatchInput {
  group_id: number;
  name?: string;
  user_ids?: Array<number>;
  twofa_required?: boolean;
  custom_fields?: CustomFields;
  custom_field_values?: CustomFieldValues;
}

export interface UpdateJournalViaPatchInput {
  journal_id: number;
  /**
   * On Redmine 6.1.0 to 6.1.3 and on 7.0.0, a journal left with empty `notes` and no property changes (`details`) is deleted. On 6.1.4, 7.0.1 and later it remains editable but is omitted from the issue's `include=journals` response until notes are added.
   */
  notes?: string | null;
  /**
   * Mark the notes as private. Requires the Set notes as private permission. Private notes are visible to their author and users with the View private notes permission.
   */
  private_notes?: boolean;
}

export interface UploadAttachmentFileInput {
  /**
   * Filename for the uploaded file. If not provided, a random hexadecimal name is generated.
   */
  filename?: string;
  /**
   * MIME type of the file (e.g., `application/pdf`, `image/png`). If not provided, auto-detected from the filename.
   */
  content_type?: string;
  file: BinarySource;
}

export interface DownloadAttachmentByIdInput {
  attachment_id: number;
}

export const getIssues: Op<"getIssues", GetIssuesInput, Listing<IssueSummary>> = {
  id: "getIssues",
  method: "GET",
  path: "issues.json",
  pathParams: [],
  query: { sort: "scalar", include: "csv", query_id: "scalar" },
  filters: {
    issue_id: { ops: ["=", ">=", "<=", "><", "*", "!*"], join: "," },
    project_id: { ops: ["=", "!"] },
    subproject_id: { ops: ["=", "!", "*", "!*"], scoped: true },
    tracker_id: { ops: ["=", "!", "ev", "!ev", "cf"] },
    status_id: {
      ops: ["o", "=", "!", "c", "*", "ev", "!ev", "cf"],
      words: { open: "o", closed: "c", any: "*" },
    },
    priority_id: { ops: ["=", "!", "ev", "!ev", "cf"] },
    assigned_to_id: { ops: ["=", "!", "*", "!*", "ev", "!ev", "cf"] },
    author_id: { ops: ["=", "!"] },
    "author.group": { ops: ["=", "!"] },
    "author.role": { ops: ["=", "!"] },
    member_of_group: { ops: ["=", "!", "*", "!*"] },
    assigned_to_role: { ops: ["=", "!", "*", "!*"] },
    fixed_version_id: { ops: ["=", "!", "*", "!*", "ev", "!ev", "cf"] },
    "fixed_version.due_date": {
      ops: [
        "=",
        ">=",
        "<=",
        "><",
        "t",
        "ld",
        "nd",
        "w",
        "lw",
        "l2w",
        "nw",
        "m",
        "lm",
        "nm",
        "y",
        "t-",
        ">t-",
        "<t-",
        "><t-",
        "t+",
        ">t+",
        "<t+",
        "><t+",
        "*",
        "!*",
      ],
    },
    "fixed_version.status": { ops: ["=", "!"] },
    category_id: { ops: ["=", "!", "*", "!*", "ev", "!ev", "cf"], scoped: true },
    parent_id: { ops: ["=", "~", "*", "!*"], join: "," },
    child_id: { ops: ["=", "~", "*", "!*"], join: "," },
    subject: { ops: ["~", "!~", "*~", "^", "$", "*", "!*"] },
    description: { ops: ["~", "!~", "*~", "^", "$", "*", "!*"] },
    notes: { ops: ["~", "!~", "*~", "^", "$", "*", "!*"] },
    created_on: {
      ops: [
        "=",
        ">=",
        "<=",
        "><",
        "t",
        "ld",
        "w",
        "lw",
        "l2w",
        "m",
        "lm",
        "y",
        "t-",
        ">t-",
        "<t-",
        "><t-",
        "*",
        "!*",
      ],
    },
    updated_on: {
      ops: [
        "=",
        ">=",
        "<=",
        "><",
        "t",
        "ld",
        "w",
        "lw",
        "l2w",
        "m",
        "lm",
        "y",
        "t-",
        ">t-",
        "<t-",
        "><t-",
        "*",
        "!*",
      ],
    },
    closed_on: {
      ops: [
        "=",
        ">=",
        "<=",
        "><",
        "t",
        "ld",
        "w",
        "lw",
        "l2w",
        "m",
        "lm",
        "y",
        "t-",
        ">t-",
        "<t-",
        "><t-",
        "*",
        "!*",
      ],
    },
    start_date: {
      ops: [
        "=",
        ">=",
        "<=",
        "><",
        "t",
        "ld",
        "nd",
        "w",
        "lw",
        "l2w",
        "nw",
        "m",
        "lm",
        "nm",
        "y",
        "t-",
        ">t-",
        "<t-",
        "><t-",
        "t+",
        ">t+",
        "<t+",
        "><t+",
        "*",
        "!*",
      ],
    },
    due_date: {
      ops: [
        "=",
        ">=",
        "<=",
        "><",
        "t",
        "ld",
        "nd",
        "w",
        "lw",
        "l2w",
        "nw",
        "m",
        "lm",
        "nm",
        "y",
        "t-",
        ">t-",
        "<t-",
        "><t-",
        "t+",
        ">t+",
        "<t+",
        "><t+",
        "*",
        "!*",
      ],
    },
    estimated_hours: { ops: ["=", ">=", "<=", "><", "*", "!*"] },
    spent_time: { ops: ["=", ">=", "<=", "><", "*", "!*"] },
    done_ratio: { ops: ["=", ">=", "<=", "><", "*", "!*"], join: "," },
    is_private: { ops: ["=", "!"] },
    attachment: { ops: ["~", "!~", "*~", "^", "$", "*", "!*"] },
    attachment_description: { ops: ["~", "!~", "*~", "^", "$", "*", "!*"] },
    watcher_id: { ops: ["=", "!"] },
    updated_by: { ops: ["=", "!"] },
    last_updated_by: { ops: ["=", "!"] },
    "project.status": { ops: ["=", "!"] },
    relates: { ops: ["=", "!", "=p", "=!p", "!p", "*o", "!o", "*", "!*"], join: "," },
    duplicates: { ops: ["=", "!", "=p", "=!p", "!p", "*o", "!o", "*", "!*"], join: "," },
    duplicated: { ops: ["=", "!", "=p", "=!p", "!p", "*o", "!o", "*", "!*"], join: "," },
    blocks: { ops: ["=", "!", "=p", "=!p", "!p", "*o", "!o", "*", "!*"], join: "," },
    blocked: { ops: ["=", "!", "=p", "=!p", "!p", "*o", "!o", "*", "!*"], join: "," },
    precedes: { ops: ["=", "!", "=p", "=!p", "!p", "*o", "!o", "*", "!*"], join: "," },
    follows: { ops: ["=", "!", "=p", "=!p", "!p", "*o", "!o", "*", "!*"], join: "," },
    copied_to: { ops: ["=", "!", "=p", "=!p", "!p", "*o", "!o", "*", "!*"], join: "," },
    copied_from: { ops: ["=", "!", "=p", "=!p", "!p", "*o", "!o", "*", "!*"], join: "," },
    any_searchable: { ops: ["~", "*~", "!~"] },
  },
  customFieldFilters: true,
  body: null,
  response: { kind: "list", items: "issues", paged: true, keyset: { param: "issue_id" } },
  includes: ["attachments", "relations"],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "stable",
};

export const createIssue: Op<"createIssue", CreateIssueInput, Promise<Issue>> = {
  id: "createIssue",
  method: "POST",
  path: "issues.json",
  pathParams: [],
  query: {
    include: "csv",
    copy_from: "scalar",
    link_copy: "scalar",
    copy_attachments: "scalar",
    copy_subtasks: "scalar",
  },
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "issue", siblings: [], uploads: "uploads" },
  response: { kind: "item", unwrap: "issue" },
  includes: ["attachments", "watchers"],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "stable",
};

export const deleteIssues: Op<"deleteIssues", DeleteIssuesInput, Promise<void>> = {
  id: "deleteIssues",
  method: "DELETE",
  path: "issues.json",
  pathParams: [],
  query: { ids: "brackets", todo: "scalar", reassign_to_id: "scalar" },
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "idempotent",
  stability: "stable",
};

export const getIssue: Op<"getIssue", GetIssueInput, Promise<Issue>> = {
  id: "getIssue",
  method: "GET",
  path: "issues/{issue_id}.json",
  pathParams: ["issue_id"],
  query: { include: "csv" },
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "item", unwrap: "issue" },
  includes: [
    "children",
    "attachments",
    "relations",
    "changesets",
    "journals",
    "watchers",
    "allowed_statuses",
  ],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "stable",
};

export const updateIssue: Op<"updateIssue", UpdateIssueInput, Promise<void>> = {
  id: "updateIssue",
  method: "PUT",
  path: "issues/{issue_id}.json",
  pathParams: ["issue_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: {
    kind: "json",
    envelope: "issue",
    siblings: [],
    clear: ["assigned_to_id"],
    uploads: "uploads",
  },
  journalProof: "expect",
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "stable",
};

export const updateIssueViaPatch: Op<
  "updateIssueViaPatch",
  UpdateIssueViaPatchInput,
  Promise<void>
> = {
  id: "updateIssueViaPatch",
  method: "PATCH",
  path: "issues/{issue_id}.json",
  pathParams: ["issue_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "issue", siblings: [], uploads: "uploads" },
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "stable",
};

export const deleteIssue: Op<"deleteIssue", DeleteIssueInput, Promise<void>> = {
  id: "deleteIssue",
  method: "DELETE",
  path: "issues/{issue_id}.json",
  pathParams: ["issue_id"],
  query: { todo: "scalar", reassign_to_id: "scalar" },
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "idempotent",
  stability: "stable",
};

export const getIssuesByProject: Op<
  "getIssuesByProject",
  GetIssuesByProjectInput,
  Listing<IssueSummary>
> = {
  id: "getIssuesByProject",
  method: "GET",
  path: "projects/{project_id}/issues.json",
  pathParams: ["project_id"],
  query: { sort: "scalar", include: "csv", query_id: "scalar" },
  filters: {
    issue_id: { ops: ["=", ">=", "<=", "><", "*", "!*"], join: "," },
    subproject_id: { ops: ["=", "!", "*", "!*"], scoped: true },
    tracker_id: { ops: ["=", "!", "ev", "!ev", "cf"] },
    status_id: {
      ops: ["o", "=", "!", "c", "*", "ev", "!ev", "cf"],
      words: { open: "o", closed: "c", any: "*" },
    },
    priority_id: { ops: ["=", "!", "ev", "!ev", "cf"] },
    assigned_to_id: { ops: ["=", "!", "*", "!*", "ev", "!ev", "cf"] },
    author_id: { ops: ["=", "!"] },
    "author.group": { ops: ["=", "!"] },
    "author.role": { ops: ["=", "!"] },
    member_of_group: { ops: ["=", "!", "*", "!*"] },
    assigned_to_role: { ops: ["=", "!", "*", "!*"] },
    fixed_version_id: { ops: ["=", "!", "*", "!*", "ev", "!ev", "cf"] },
    "fixed_version.due_date": {
      ops: [
        "=",
        ">=",
        "<=",
        "><",
        "t",
        "ld",
        "nd",
        "w",
        "lw",
        "l2w",
        "nw",
        "m",
        "lm",
        "nm",
        "y",
        "t-",
        ">t-",
        "<t-",
        "><t-",
        "t+",
        ">t+",
        "<t+",
        "><t+",
        "*",
        "!*",
      ],
    },
    "fixed_version.status": { ops: ["=", "!"] },
    category_id: { ops: ["=", "!", "*", "!*", "ev", "!ev", "cf"], scoped: true },
    parent_id: { ops: ["=", "~", "*", "!*"], join: "," },
    child_id: { ops: ["=", "~", "*", "!*"], join: "," },
    subject: { ops: ["~", "!~", "*~", "^", "$", "*", "!*"] },
    description: { ops: ["~", "!~", "*~", "^", "$", "*", "!*"] },
    notes: { ops: ["~", "!~", "*~", "^", "$", "*", "!*"] },
    created_on: {
      ops: [
        "=",
        ">=",
        "<=",
        "><",
        "t",
        "ld",
        "w",
        "lw",
        "l2w",
        "m",
        "lm",
        "y",
        "t-",
        ">t-",
        "<t-",
        "><t-",
        "*",
        "!*",
      ],
    },
    updated_on: {
      ops: [
        "=",
        ">=",
        "<=",
        "><",
        "t",
        "ld",
        "w",
        "lw",
        "l2w",
        "m",
        "lm",
        "y",
        "t-",
        ">t-",
        "<t-",
        "><t-",
        "*",
        "!*",
      ],
    },
    closed_on: {
      ops: [
        "=",
        ">=",
        "<=",
        "><",
        "t",
        "ld",
        "w",
        "lw",
        "l2w",
        "m",
        "lm",
        "y",
        "t-",
        ">t-",
        "<t-",
        "><t-",
        "*",
        "!*",
      ],
    },
    start_date: {
      ops: [
        "=",
        ">=",
        "<=",
        "><",
        "t",
        "ld",
        "nd",
        "w",
        "lw",
        "l2w",
        "nw",
        "m",
        "lm",
        "nm",
        "y",
        "t-",
        ">t-",
        "<t-",
        "><t-",
        "t+",
        ">t+",
        "<t+",
        "><t+",
        "*",
        "!*",
      ],
    },
    due_date: {
      ops: [
        "=",
        ">=",
        "<=",
        "><",
        "t",
        "ld",
        "nd",
        "w",
        "lw",
        "l2w",
        "nw",
        "m",
        "lm",
        "nm",
        "y",
        "t-",
        ">t-",
        "<t-",
        "><t-",
        "t+",
        ">t+",
        "<t+",
        "><t+",
        "*",
        "!*",
      ],
    },
    estimated_hours: { ops: ["=", ">=", "<=", "><", "*", "!*"] },
    spent_time: { ops: ["=", ">=", "<=", "><", "*", "!*"] },
    done_ratio: { ops: ["=", ">=", "<=", "><", "*", "!*"], join: "," },
    is_private: { ops: ["=", "!"] },
    attachment: { ops: ["~", "!~", "*~", "^", "$", "*", "!*"] },
    attachment_description: { ops: ["~", "!~", "*~", "^", "$", "*", "!*"] },
    watcher_id: { ops: ["=", "!"] },
    updated_by: { ops: ["=", "!"] },
    last_updated_by: { ops: ["=", "!"] },
    "project.status": { ops: ["=", "!"] },
    relates: { ops: ["=", "!", "=p", "=!p", "!p", "*o", "!o", "*", "!*"], join: "," },
    duplicates: { ops: ["=", "!", "=p", "=!p", "!p", "*o", "!o", "*", "!*"], join: "," },
    duplicated: { ops: ["=", "!", "=p", "=!p", "!p", "*o", "!o", "*", "!*"], join: "," },
    blocks: { ops: ["=", "!", "=p", "=!p", "!p", "*o", "!o", "*", "!*"], join: "," },
    blocked: { ops: ["=", "!", "=p", "=!p", "!p", "*o", "!o", "*", "!*"], join: "," },
    precedes: { ops: ["=", "!", "=p", "=!p", "!p", "*o", "!o", "*", "!*"], join: "," },
    follows: { ops: ["=", "!", "=p", "=!p", "!p", "*o", "!o", "*", "!*"], join: "," },
    copied_to: { ops: ["=", "!", "=p", "=!p", "!p", "*o", "!o", "*", "!*"], join: "," },
    copied_from: { ops: ["=", "!", "=p", "=!p", "!p", "*o", "!o", "*", "!*"], join: "," },
    any_searchable: { ops: ["~", "*~", "!~"] },
  },
  customFieldFilters: true,
  body: null,
  response: { kind: "list", items: "issues", paged: true },
  includes: ["attachments", "relations"],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "stable",
};

export const createIssueUnderProject: Op<
  "createIssueUnderProject",
  CreateIssueUnderProjectInput,
  Promise<Issue>
> = {
  id: "createIssueUnderProject",
  method: "POST",
  path: "projects/{project_id}/issues.json",
  pathParams: ["project_id"],
  query: {
    include: "csv",
    copy_from: "scalar",
    link_copy: "scalar",
    copy_attachments: "scalar",
    copy_subtasks: "scalar",
  },
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "issue", siblings: [], uploads: "uploads" },
  response: { kind: "item", unwrap: "issue" },
  includes: ["attachments", "watchers"],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "stable",
};

export const addWatcher: Op<"addWatcher", AddWatcherInput, Promise<void>> = {
  id: "addWatcher",
  method: "POST",
  path: "issues/{issue_id}/watchers.json",
  pathParams: ["issue_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "watcher", siblings: [] },
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "stable",
};

export const removeWatcher: Op<"removeWatcher", RemoveWatcherInput, Promise<void>> = {
  id: "removeWatcher",
  method: "DELETE",
  path: "issues/{issue_id}/watchers/{user_id}.json",
  pathParams: ["issue_id", "user_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "idempotent",
  stability: "stable",
};

export const getProjects: Op<"getProjects", GetProjectsInput, Listing<ProjectSummary>> = {
  id: "getProjects",
  method: "GET",
  path: "projects.json",
  pathParams: [],
  query: { include: "csv", query_id: "scalar", sort: "scalar" },
  filters: {
    status: { ops: ["=", "!"] },
    id: { ops: ["=", "!"] },
    name: { ops: ["~", "!~", "*~", "^", "$", "*", "!*"] },
    description: { ops: ["~", "!~", "*~", "^", "$", "*", "!*"] },
    parent_id: { ops: ["=", "!", "*", "!*"] },
    is_public: { ops: ["=", "!"] },
    created_on: {
      ops: [
        "=",
        ">=",
        "<=",
        "><",
        "t",
        "ld",
        "w",
        "lw",
        "l2w",
        "m",
        "lm",
        "y",
        "t-",
        ">t-",
        "<t-",
        "><t-",
        "*",
        "!*",
      ],
    },
    updated_on: {
      ops: [
        "=",
        ">=",
        "<=",
        "><",
        "t",
        "ld",
        "w",
        "lw",
        "l2w",
        "m",
        "lm",
        "y",
        "t-",
        ">t-",
        "<t-",
        "><t-",
        "*",
        "!*",
      ],
    },
  },
  customFieldFilters: true,
  body: null,
  response: { kind: "list", items: "projects", paged: true },
  includes: [
    "trackers",
    "issue_categories",
    "time_entry_activities",
    "enabled_modules",
    "issue_custom_fields",
  ],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "stable",
};

export const createProject: Op<"createProject", CreateProjectInput, Promise<Project>> = {
  id: "createProject",
  method: "POST",
  path: "projects.json",
  pathParams: [],
  query: { include: "csv" },
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "project", siblings: [] },
  response: { kind: "item", unwrap: "project" },
  includes: [
    "trackers",
    "issue_categories",
    "time_entry_activities",
    "enabled_modules",
    "issue_custom_fields",
  ],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "stable",
};

export const getProject: Op<"getProject", GetProjectInput, Promise<Project>> = {
  id: "getProject",
  method: "GET",
  path: "projects/{project_id}.json",
  pathParams: ["project_id"],
  query: { include: "csv" },
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "item", unwrap: "project" },
  includes: [
    "trackers",
    "issue_categories",
    "time_entry_activities",
    "enabled_modules",
    "issue_custom_fields",
  ],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "stable",
};

export const updateProject: Op<"updateProject", UpdateProjectInput, Promise<void>> = {
  id: "updateProject",
  method: "PUT",
  path: "projects/{project_id}.json",
  pathParams: ["project_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "project", siblings: [] },
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "stable",
};

export const updateProjectViaPatch: Op<
  "updateProjectViaPatch",
  UpdateProjectViaPatchInput,
  Promise<void>
> = {
  id: "updateProjectViaPatch",
  method: "PATCH",
  path: "projects/{project_id}.json",
  pathParams: ["project_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "project", siblings: [] },
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "stable",
};

export const deleteProject: Op<"deleteProject", DeleteProjectInput, Promise<void>> = {
  id: "deleteProject",
  method: "DELETE",
  path: "projects/{project_id}.json",
  pathParams: ["project_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "idempotent",
  stability: "stable",
};

export const archiveProjectViaPost: Op<
  "archiveProjectViaPost",
  ArchiveProjectViaPostInput,
  Promise<void>
> = {
  id: "archiveProjectViaPost",
  method: "POST",
  path: "projects/{project_id}/archive.json",
  pathParams: ["project_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "stable",
};

export const archiveProject: Op<"archiveProject", ArchiveProjectInput, Promise<void>> = {
  id: "archiveProject",
  method: "PUT",
  path: "projects/{project_id}/archive.json",
  pathParams: ["project_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "stable",
};

export const unarchiveProjectViaPost: Op<
  "unarchiveProjectViaPost",
  UnarchiveProjectViaPostInput,
  Promise<void>
> = {
  id: "unarchiveProjectViaPost",
  method: "POST",
  path: "projects/{project_id}/unarchive.json",
  pathParams: ["project_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "stable",
};

export const unarchiveProject: Op<"unarchiveProject", UnarchiveProjectInput, Promise<void>> = {
  id: "unarchiveProject",
  method: "PUT",
  path: "projects/{project_id}/unarchive.json",
  pathParams: ["project_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "stable",
};

export const getMemberships: Op<"getMemberships", GetMembershipsInput, Listing<Membership>> = {
  id: "getMemberships",
  method: "GET",
  path: "projects/{project_id}/memberships.json",
  pathParams: ["project_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "list", items: "memberships", paged: true },
  includes: [],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "alpha",
};

export const createMembership: Op<
  "createMembership",
  CreateMembershipInput,
  Promise<Membership>
> = {
  id: "createMembership",
  method: "POST",
  path: "projects/{project_id}/memberships.json",
  pathParams: ["project_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "membership", siblings: [] },
  response: { kind: "item", unwrap: "membership" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "alpha",
};

export const getMembership: Op<"getMembership", GetMembershipInput, Promise<Membership>> = {
  id: "getMembership",
  method: "GET",
  path: "memberships/{membership_id}.json",
  pathParams: ["membership_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "item", unwrap: "membership" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "alpha",
};

export const updateMembership: Op<"updateMembership", UpdateMembershipInput, Promise<void>> = {
  id: "updateMembership",
  method: "PUT",
  path: "memberships/{membership_id}.json",
  pathParams: ["membership_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "membership", siblings: [] },
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "alpha",
};

export const updateMembershipViaPatch: Op<
  "updateMembershipViaPatch",
  UpdateMembershipViaPatchInput,
  Promise<void>
> = {
  id: "updateMembershipViaPatch",
  method: "PATCH",
  path: "memberships/{membership_id}.json",
  pathParams: ["membership_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "membership", siblings: [] },
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "alpha",
};

export const deleteMembership: Op<"deleteMembership", DeleteMembershipInput, Promise<void>> = {
  id: "deleteMembership",
  method: "DELETE",
  path: "memberships/{membership_id}.json",
  pathParams: ["membership_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "idempotent",
  stability: "alpha",
};

export const closeProjectViaPost: Op<
  "closeProjectViaPost",
  CloseProjectViaPostInput,
  Promise<void>
> = {
  id: "closeProjectViaPost",
  method: "POST",
  path: "projects/{project_id}/close.json",
  pathParams: ["project_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "stable",
};

export const closeProject: Op<"closeProject", CloseProjectInput, Promise<void>> = {
  id: "closeProject",
  method: "PUT",
  path: "projects/{project_id}/close.json",
  pathParams: ["project_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "stable",
};

export const reopenProjectViaPost: Op<
  "reopenProjectViaPost",
  ReopenProjectViaPostInput,
  Promise<void>
> = {
  id: "reopenProjectViaPost",
  method: "POST",
  path: "projects/{project_id}/reopen.json",
  pathParams: ["project_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "stable",
};

export const reopenProject: Op<"reopenProject", ReopenProjectInput, Promise<void>> = {
  id: "reopenProject",
  method: "PUT",
  path: "projects/{project_id}/reopen.json",
  pathParams: ["project_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "stable",
};

export const getUsers: Op<"getUsers", GetUsersInput, Listing<UserSummary>> = {
  id: "getUsers",
  method: "GET",
  path: "users.json",
  pathParams: [],
  query: { include: "csv", name: "scalar", group_id: "scalar", query_id: "scalar", sort: "scalar" },
  filters: {
    status: { ops: ["=", "!", "*", "!*"] },
    auth_source_id: { ops: ["=", "!", "*", "!*"] },
    twofa_scheme: { ops: ["=", "!", "*", "!*"] },
    login: { ops: ["=", "~", "*~", "!~", "!", "^", "$", "*", "!*"] },
    firstname: { ops: ["=", "~", "*~", "!~", "!", "^", "$", "*", "!*"] },
    lastname: { ops: ["=", "~", "*~", "!~", "!", "^", "$", "*", "!*"] },
    mail: { ops: ["=", "~", "*~", "!~", "!", "^", "$", "*", "!*"] },
    created_on: {
      ops: [
        "=",
        ">=",
        "<=",
        "><",
        ">t-",
        "<t-",
        "><t-",
        "t-",
        "t",
        "ld",
        "w",
        "lw",
        "l2w",
        "m",
        "lm",
        "y",
        "*",
        "!*",
      ],
    },
    last_login_on: {
      ops: [
        "=",
        ">=",
        "<=",
        "><",
        ">t-",
        "<t-",
        "><t-",
        "t-",
        "t",
        "ld",
        "w",
        "lw",
        "l2w",
        "m",
        "lm",
        "y",
        "*",
        "!*",
      ],
    },
    admin: { ops: ["=", "!"] },
    is_member_of_group: { ops: ["=", "!", "*", "!*"] },
  },
  customFieldFilters: true,
  body: null,
  response: { kind: "list", items: "users", paged: true },
  includes: ["auth_source"],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "stable",
};

export const createUser: Op<"createUser", CreateUserInput, Promise<User>> = {
  id: "createUser",
  method: "POST",
  path: "users.json",
  pathParams: [],
  query: { include: "csv" },
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "user", siblings: ["send_information", "pref"] },
  response: { kind: "item", unwrap: "user" },
  includes: ["groups", "auth_source"],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "stable",
};

export const getUser: Op<"getUser", GetUserInput, Promise<User>> = {
  id: "getUser",
  method: "GET",
  path: "users/{user_id}.json",
  pathParams: ["user_id"],
  query: { include: "csv" },
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "item", unwrap: "user" },
  includes: ["memberships", "groups", "auth_source"],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "stable",
};

export const updateUser: Op<"updateUser", UpdateUserInput, Promise<void>> = {
  id: "updateUser",
  method: "PUT",
  path: "users/{user_id}.json",
  pathParams: ["user_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "user", siblings: ["send_information", "pref"] },
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "stable",
};

export const updateUserViaPatch: Op<
  "updateUserViaPatch",
  UpdateUserViaPatchInput,
  Promise<void>
> = {
  id: "updateUserViaPatch",
  method: "PATCH",
  path: "users/{user_id}.json",
  pathParams: ["user_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "user", siblings: ["send_information", "pref"] },
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "stable",
};

export const deleteUser: Op<"deleteUser", DeleteUserInput, Promise<void>> = {
  id: "deleteUser",
  method: "DELETE",
  path: "users/{user_id}.json",
  pathParams: ["user_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "idempotent",
  stability: "stable",
};

export const getCurrentUser: Op<"getCurrentUser", GetCurrentUserInput, Promise<User>> = {
  id: "getCurrentUser",
  method: "GET",
  path: "users/current.json",
  pathParams: [],
  query: { include: "csv" },
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "item", unwrap: "user" },
  includes: ["memberships", "groups", "auth_source"],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "stable",
};

export const getTimeEntries: Op<"getTimeEntries", GetTimeEntriesInput, Listing<TimeEntry>> = {
  id: "getTimeEntries",
  method: "GET",
  path: "time_entries.json",
  pathParams: [],
  query: { from: "scalar", to: "scalar", sort: "scalar", query_id: "scalar" },
  filters: {
    user_id: { ops: ["=", "!", "*", "!*"] },
    project_id: { ops: ["=", "!"] },
    spent_on: {
      ops: [
        "=",
        ">=",
        "<=",
        "><",
        ">t-",
        "<t-",
        "><t-",
        "t-",
        "t",
        "ld",
        "w",
        "lw",
        "l2w",
        "m",
        "lm",
        "y",
        "*",
        "!*",
      ],
    },
    subproject_id: { ops: ["=", "!", "*", "!*"], scoped: true },
    issue_id: { ops: ["=", "~", "*", "!*"] },
    "issue.tracker_id": { ops: ["=", "!"] },
    "issue.status_id": { ops: ["=", "!"] },
    "issue.fixed_version_id": { ops: ["=", "!"] },
    "issue.parent_id": { ops: ["=", "~", "*", "!*"], join: "," },
    "issue.category_id": { ops: ["=", "!", "*", "!*"], scoped: true },
    "issue.subject": { ops: ["~", "*~", "!~", "^", "$", "*", "!*"] },
    "user.group": { ops: ["=", "!", "*", "!*"] },
    "user.role": { ops: ["=", "!", "*", "!*"] },
    author_id: { ops: ["=", "!", "*", "!*"] },
    activity_id: { ops: ["=", "!"] },
    "project.status": { ops: ["=", "!"] },
    comments: { ops: ["~", "*~", "!~", "^", "$", "*", "!*"] },
    hours: { ops: ["=", ">=", "<=", "><", "*", "!*"] },
  },
  customFieldFilters: true,
  queryIdIgnores: ["from", "to"],
  body: null,
  response: { kind: "list", items: "time_entries", paged: true },
  includes: [],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "stable",
};

export const createTimeEntry: Op<"createTimeEntry", CreateTimeEntryInput, Promise<TimeEntry>> = {
  id: "createTimeEntry",
  method: "POST",
  path: "time_entries.json",
  pathParams: [],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "time_entry", siblings: [] },
  response: { kind: "item", unwrap: "time_entry" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "stable",
};

export const getTimeEntry: Op<"getTimeEntry", GetTimeEntryInput, Promise<TimeEntry>> = {
  id: "getTimeEntry",
  method: "GET",
  path: "time_entries/{time_entry_id}.json",
  pathParams: ["time_entry_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "item", unwrap: "time_entry" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "stable",
};

export const updateTimeEntry: Op<"updateTimeEntry", UpdateTimeEntryInput, Promise<void>> = {
  id: "updateTimeEntry",
  method: "PUT",
  path: "time_entries/{time_entry_id}.json",
  pathParams: ["time_entry_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "time_entry", siblings: [] },
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "stable",
};

export const updateTimeEntryViaPatch: Op<
  "updateTimeEntryViaPatch",
  UpdateTimeEntryViaPatchInput,
  Promise<void>
> = {
  id: "updateTimeEntryViaPatch",
  method: "PATCH",
  path: "time_entries/{time_entry_id}.json",
  pathParams: ["time_entry_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "time_entry", siblings: [] },
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "stable",
};

export const deleteTimeEntry: Op<"deleteTimeEntry", DeleteTimeEntryInput, Promise<void>> = {
  id: "deleteTimeEntry",
  method: "DELETE",
  path: "time_entries/{time_entry_id}.json",
  pathParams: ["time_entry_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "idempotent",
  stability: "stable",
};

export const getTimeEntriesByProject: Op<
  "getTimeEntriesByProject",
  GetTimeEntriesByProjectInput,
  Listing<TimeEntry>
> = {
  id: "getTimeEntriesByProject",
  method: "GET",
  path: "projects/{project_id}/time_entries.json",
  pathParams: ["project_id"],
  query: { from: "scalar", to: "scalar", sort: "scalar", query_id: "scalar" },
  filters: {
    user_id: { ops: ["=", "!", "*", "!*"] },
    spent_on: {
      ops: [
        "=",
        ">=",
        "<=",
        "><",
        ">t-",
        "<t-",
        "><t-",
        "t-",
        "t",
        "ld",
        "w",
        "lw",
        "l2w",
        "m",
        "lm",
        "y",
        "*",
        "!*",
      ],
    },
    subproject_id: { ops: ["=", "!", "*", "!*"], scoped: true },
    issue_id: { ops: ["=", "~", "*", "!*"] },
    "issue.tracker_id": { ops: ["=", "!"] },
    "issue.status_id": { ops: ["=", "!"] },
    "issue.fixed_version_id": { ops: ["=", "!"] },
    "issue.parent_id": { ops: ["=", "~", "*", "!*"], join: "," },
    "issue.category_id": { ops: ["=", "!", "*", "!*"], scoped: true },
    "issue.subject": { ops: ["~", "*~", "!~", "^", "$", "*", "!*"] },
    "user.group": { ops: ["=", "!", "*", "!*"] },
    "user.role": { ops: ["=", "!", "*", "!*"] },
    author_id: { ops: ["=", "!", "*", "!*"] },
    activity_id: { ops: ["=", "!"] },
    "project.status": { ops: ["=", "!"] },
    comments: { ops: ["~", "*~", "!~", "^", "$", "*", "!*"] },
    hours: { ops: ["=", ">=", "<=", "><", "*", "!*"] },
  },
  customFieldFilters: true,
  queryIdIgnores: ["from", "to"],
  body: null,
  response: { kind: "list", items: "time_entries", paged: true },
  includes: [],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "stable",
};

export const createTimeEntryUnderProject: Op<
  "createTimeEntryUnderProject",
  CreateTimeEntryUnderProjectInput,
  Promise<TimeEntry>
> = {
  id: "createTimeEntryUnderProject",
  method: "POST",
  path: "projects/{project_id}/time_entries.json",
  pathParams: ["project_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "time_entry", siblings: [] },
  response: { kind: "item", unwrap: "time_entry" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "stable",
};

export const createTimeEntryUnderIssue: Op<
  "createTimeEntryUnderIssue",
  CreateTimeEntryUnderIssueInput,
  Promise<TimeEntry>
> = {
  id: "createTimeEntryUnderIssue",
  method: "POST",
  path: "issues/{issue_id}/time_entries.json",
  pathParams: ["issue_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "time_entry", siblings: [] },
  response: { kind: "item", unwrap: "time_entry" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "stable",
};

export const getNewsList: Op<"getNewsList", GetNewsListInput, Listing<NewsSummary>> = {
  id: "getNewsList",
  method: "GET",
  path: "news.json",
  pathParams: [],
  query: { project_id: "scalar" },
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "list", items: "news", paged: true },
  includes: [],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "stable",
};

export const getNews: Op<"getNews", GetNewsInput, Promise<News>> = {
  id: "getNews",
  method: "GET",
  path: "news/{news_id}.json",
  pathParams: ["news_id"],
  query: { include: "csv" },
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "item", unwrap: "news" },
  includes: ["attachments", "comments"],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "stable",
};

export const updateNews: Op<"updateNews", UpdateNewsInput, Promise<void>> = {
  id: "updateNews",
  method: "PUT",
  path: "news/{news_id}.json",
  pathParams: ["news_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "news", siblings: [], uploads: "uploads" },
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "stable",
};

export const updateNewsViaPatch: Op<
  "updateNewsViaPatch",
  UpdateNewsViaPatchInput,
  Promise<void>
> = {
  id: "updateNewsViaPatch",
  method: "PATCH",
  path: "news/{news_id}.json",
  pathParams: ["news_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "news", siblings: [], uploads: "uploads" },
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "stable",
};

export const deleteNews: Op<"deleteNews", DeleteNewsInput, Promise<void>> = {
  id: "deleteNews",
  method: "DELETE",
  path: "news/{news_id}.json",
  pathParams: ["news_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "idempotent",
  stability: "stable",
};

export const getNewsListByProject: Op<
  "getNewsListByProject",
  GetNewsListByProjectInput,
  Listing<NewsSummary>
> = {
  id: "getNewsListByProject",
  method: "GET",
  path: "projects/{project_id}/news.json",
  pathParams: ["project_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "list", items: "news", paged: true },
  includes: [],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "stable",
};

export const createNews: Op<"createNews", CreateNewsInput, Promise<void>> = {
  id: "createNews",
  method: "POST",
  path: "projects/{project_id}/news.json",
  pathParams: ["project_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "news", siblings: [], uploads: "uploads" },
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "stable",
};

export const getIssueRelations: Op<
  "getIssueRelations",
  GetIssueRelationsInput,
  Listing<IssueRelation>
> = {
  id: "getIssueRelations",
  method: "GET",
  path: "issues/{issue_id}/relations.json",
  pathParams: ["issue_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "list", items: "relations", paged: false },
  includes: [],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "alpha",
};

export const createIssueRelation: Op<
  "createIssueRelation",
  CreateIssueRelationInput,
  Promise<IssueRelation>
> = {
  id: "createIssueRelation",
  method: "POST",
  path: "issues/{issue_id}/relations.json",
  pathParams: ["issue_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "relation", siblings: [] },
  response: { kind: "item", unwrap: "relation" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "alpha",
};

export const getIssueRelation: Op<
  "getIssueRelation",
  GetIssueRelationInput,
  Promise<IssueRelation>
> = {
  id: "getIssueRelation",
  method: "GET",
  path: "relations/{issue_relation_id}.json",
  pathParams: ["issue_relation_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "item", unwrap: "relation" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "alpha",
};

export const deleteIssueRelation: Op<
  "deleteIssueRelation",
  DeleteIssueRelationInput,
  Promise<void>
> = {
  id: "deleteIssueRelation",
  method: "DELETE",
  path: "relations/{issue_relation_id}.json",
  pathParams: ["issue_relation_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "idempotent",
  stability: "alpha",
};

export const getVersionsByProject: Op<
  "getVersionsByProject",
  GetVersionsByProjectInput,
  Listing<VersionSummary>
> = {
  id: "getVersionsByProject",
  method: "GET",
  path: "projects/{project_id}/versions.json",
  pathParams: ["project_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "list", items: "versions", paged: false },
  includes: [],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "alpha",
};

export const createVersion: Op<"createVersion", CreateVersionInput, Promise<Version>> = {
  id: "createVersion",
  method: "POST",
  path: "projects/{project_id}/versions.json",
  pathParams: ["project_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "version", siblings: [] },
  response: { kind: "item", unwrap: "version" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "alpha",
};

export const getVersion: Op<"getVersion", GetVersionInput, Promise<Version>> = {
  id: "getVersion",
  method: "GET",
  path: "versions/{version_id}.json",
  pathParams: ["version_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "item", unwrap: "version" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "alpha",
};

export const updateVersion: Op<"updateVersion", UpdateVersionInput, Promise<void>> = {
  id: "updateVersion",
  method: "PUT",
  path: "versions/{version_id}.json",
  pathParams: ["version_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "version", siblings: [] },
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "alpha",
};

export const updateVersionViaPatch: Op<
  "updateVersionViaPatch",
  UpdateVersionViaPatchInput,
  Promise<void>
> = {
  id: "updateVersionViaPatch",
  method: "PATCH",
  path: "versions/{version_id}.json",
  pathParams: ["version_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "version", siblings: [] },
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "alpha",
};

export const deleteVersion: Op<"deleteVersion", DeleteVersionInput, Promise<void>> = {
  id: "deleteVersion",
  method: "DELETE",
  path: "versions/{version_id}.json",
  pathParams: ["version_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "idempotent",
  stability: "alpha",
};

export const getWikiPages: Op<"getWikiPages", GetWikiPagesInput, Listing<WikiPageSummary>> = {
  id: "getWikiPages",
  method: "GET",
  path: "projects/{project_id}/wiki/index.json",
  pathParams: ["project_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "list", items: "wiki_pages", paged: false },
  includes: [],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "alpha",
};

export const getWikiPage: Op<"getWikiPage", GetWikiPageInput, Promise<WikiPage>> = {
  id: "getWikiPage",
  method: "GET",
  path: "projects/{project_id}/wiki/{wiki_page_title}.json",
  pathParams: ["project_id", "wiki_page_title"],
  query: { include: "csv", version: "scalar" },
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "item", unwrap: "wiki_page" },
  includes: ["attachments"],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "alpha",
};

export const updateWikiPage: Op<
  "updateWikiPage",
  UpdateWikiPageInput,
  Promise<WikiPage | undefined>
> = {
  id: "updateWikiPage",
  method: "PUT",
  path: "projects/{project_id}/wiki/{wiki_page_title}.json",
  pathParams: ["project_id", "wiki_page_title"],
  query: { include: "csv" },
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "wiki_page", siblings: [], uploads: "uploads" },
  response: { kind: "item", unwrap: "wiki_page" },
  includes: ["attachments"],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "alpha",
};

export const updateWikiPageViaPatch: Op<
  "updateWikiPageViaPatch",
  UpdateWikiPageViaPatchInput,
  Promise<WikiPage | undefined>
> = {
  id: "updateWikiPageViaPatch",
  method: "PATCH",
  path: "projects/{project_id}/wiki/{wiki_page_title}.json",
  pathParams: ["project_id", "wiki_page_title"],
  query: { include: "csv" },
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "wiki_page", siblings: [], uploads: "uploads" },
  response: { kind: "item", unwrap: "wiki_page" },
  includes: ["attachments"],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "alpha",
};

export const deleteWikiPage: Op<"deleteWikiPage", DeleteWikiPageInput, Promise<void>> = {
  id: "deleteWikiPage",
  method: "DELETE",
  path: "projects/{project_id}/wiki/{wiki_page_title}.json",
  pathParams: ["project_id", "wiki_page_title"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "idempotent",
  stability: "alpha",
};

export const getWikiPageByVersion: Op<
  "getWikiPageByVersion",
  GetWikiPageByVersionInput,
  Promise<WikiPage>
> = {
  id: "getWikiPageByVersion",
  method: "GET",
  path: "projects/{project_id}/wiki/{wiki_page_title}/{version_id}.json",
  pathParams: ["project_id", "wiki_page_title", "version_id"],
  query: { include: "csv" },
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "item", unwrap: "wiki_page" },
  includes: ["attachments"],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "alpha",
};

export const getQueries: Op<"getQueries", GetQueriesInput, Listing<Query>> = {
  id: "getQueries",
  method: "GET",
  path: "queries.json",
  pathParams: [],
  query: { type: "scalar" },
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "list", items: "queries", paged: true },
  includes: [],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "alpha",
};

export const getAttachment: Op<"getAttachment", GetAttachmentInput, Promise<Attachment>> = {
  id: "getAttachment",
  method: "GET",
  path: "attachments/{attachment_id}.json",
  pathParams: ["attachment_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "item", unwrap: "attachment" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "alpha",
};

export const updateAttachmentViaPut: Op<
  "updateAttachmentViaPut",
  UpdateAttachmentViaPutInput,
  Promise<void>
> = {
  id: "updateAttachmentViaPut",
  method: "PUT",
  path: "attachments/{attachment_id}.json",
  pathParams: ["attachment_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "attachment", siblings: [] },
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "alpha",
};

export const updateAttachment: Op<"updateAttachment", UpdateAttachmentInput, Promise<void>> = {
  id: "updateAttachment",
  method: "PATCH",
  path: "attachments/{attachment_id}.json",
  pathParams: ["attachment_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "attachment", siblings: [] },
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "alpha",
};

export const deleteAttachment: Op<"deleteAttachment", DeleteAttachmentInput, Promise<void>> = {
  id: "deleteAttachment",
  method: "DELETE",
  path: "attachments/{attachment_id}.json",
  pathParams: ["attachment_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "idempotent",
  stability: "alpha",
};

export const downloadAttachmentFile: Op<
  "downloadAttachmentFile",
  DownloadAttachmentFileInput,
  Promise<Download>
> = {
  id: "downloadAttachmentFile",
  method: "GET",
  path: "attachments/download/{attachment_id}/{filename}",
  pathParams: ["attachment_id", "filename"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "binary" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "alpha",
};

export const downloadThumbnail: Op<
  "downloadThumbnail",
  DownloadThumbnailInput,
  Promise<Download>
> = {
  id: "downloadThumbnail",
  method: "GET",
  path: "attachments/thumbnail/{attachment_id}",
  pathParams: ["attachment_id"],
  query: { size: "scalar" },
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "binary" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "alpha",
};

export const getIssueStatuses: Op<
  "getIssueStatuses",
  GetIssueStatusesInput,
  Listing<IssueStatus>
> = {
  id: "getIssueStatuses",
  method: "GET",
  path: "issue_statuses.json",
  pathParams: [],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "list", items: "issue_statuses", paged: false },
  includes: [],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "alpha",
};

export const getTrackers: Op<"getTrackers", GetTrackersInput, Listing<Tracker>> = {
  id: "getTrackers",
  method: "GET",
  path: "trackers.json",
  pathParams: [],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "list", items: "trackers", paged: false },
  includes: [],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "alpha",
};

export const getIssueCategories: Op<
  "getIssueCategories",
  GetIssueCategoriesInput,
  Listing<IssueCategory>
> = {
  id: "getIssueCategories",
  method: "GET",
  path: "projects/{project_id}/issue_categories.json",
  pathParams: ["project_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "list", items: "issue_categories", paged: false },
  includes: [],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "alpha",
};

export const createIssueCategory: Op<
  "createIssueCategory",
  CreateIssueCategoryInput,
  Promise<IssueCategory>
> = {
  id: "createIssueCategory",
  method: "POST",
  path: "projects/{project_id}/issue_categories.json",
  pathParams: ["project_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "issue_category", siblings: [] },
  response: { kind: "item", unwrap: "issue_category" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "alpha",
};

export const getIssuePriorities: Op<
  "getIssuePriorities",
  GetIssuePrioritiesInput,
  Listing<IssuePriority>
> = {
  id: "getIssuePriorities",
  method: "GET",
  path: "enumerations/issue_priorities.json",
  pathParams: [],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "list", items: "issue_priorities", paged: false },
  includes: [],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "alpha",
};

export const getTimeEntryActivities: Op<
  "getTimeEntryActivities",
  GetTimeEntryActivitiesInput,
  Listing<TimeEntryActivity>
> = {
  id: "getTimeEntryActivities",
  method: "GET",
  path: "enumerations/time_entry_activities.json",
  pathParams: [],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "list", items: "time_entry_activities", paged: false },
  includes: [],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "alpha",
};

export const getDocumentCategories: Op<
  "getDocumentCategories",
  GetDocumentCategoriesInput,
  Listing<DocumentCategory>
> = {
  id: "getDocumentCategories",
  method: "GET",
  path: "enumerations/document_categories.json",
  pathParams: [],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "list", items: "document_categories", paged: false },
  includes: [],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "alpha",
};

export const getIssueCategory: Op<
  "getIssueCategory",
  GetIssueCategoryInput,
  Promise<IssueCategory>
> = {
  id: "getIssueCategory",
  method: "GET",
  path: "issue_categories/{issue_category_id}.json",
  pathParams: ["issue_category_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "item", unwrap: "issue_category" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "alpha",
};

export const updateIssueCategory: Op<
  "updateIssueCategory",
  UpdateIssueCategoryInput,
  Promise<void>
> = {
  id: "updateIssueCategory",
  method: "PUT",
  path: "issue_categories/{issue_category_id}.json",
  pathParams: ["issue_category_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "issue_category", siblings: [] },
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "alpha",
};

export const updateIssueCategoryViaPatch: Op<
  "updateIssueCategoryViaPatch",
  UpdateIssueCategoryViaPatchInput,
  Promise<void>
> = {
  id: "updateIssueCategoryViaPatch",
  method: "PATCH",
  path: "issue_categories/{issue_category_id}.json",
  pathParams: ["issue_category_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "issue_category", siblings: [] },
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "alpha",
};

export const deleteIssueCategory: Op<
  "deleteIssueCategory",
  DeleteIssueCategoryInput,
  Promise<void>
> = {
  id: "deleteIssueCategory",
  method: "DELETE",
  path: "issue_categories/{issue_category_id}.json",
  pathParams: ["issue_category_id"],
  query: { reassign_to_id: "scalar" },
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "idempotent",
  stability: "alpha",
};

export const getRoles: Op<"getRoles", GetRolesInput, Listing<IdName>> = {
  id: "getRoles",
  method: "GET",
  path: "roles.json",
  pathParams: [],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "list", items: "roles", paged: false },
  includes: [],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "alpha",
};

export const getRole: Op<"getRole", GetRoleInput, Promise<Role>> = {
  id: "getRole",
  method: "GET",
  path: "roles/{role_id}.json",
  pathParams: ["role_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "item", unwrap: "role" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "alpha",
};

export const getGroups: Op<"getGroups", GetGroupsInput, Listing<GroupSummary>> = {
  id: "getGroups",
  method: "GET",
  path: "groups.json",
  pathParams: [],
  query: { builtin: "scalar" },
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "list", items: "groups", paged: false },
  includes: [],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "alpha",
};

export const createGroup: Op<"createGroup", CreateGroupInput, Promise<Group>> = {
  id: "createGroup",
  method: "POST",
  path: "groups.json",
  pathParams: [],
  query: { include: "csv" },
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "group", siblings: [] },
  response: { kind: "item", unwrap: "group" },
  includes: ["users", "memberships"],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "alpha",
};

export const getGroup: Op<"getGroup", GetGroupInput, Promise<Group>> = {
  id: "getGroup",
  method: "GET",
  path: "groups/{group_id}.json",
  pathParams: ["group_id"],
  query: { include: "csv" },
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "item", unwrap: "group" },
  includes: ["users", "memberships"],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "alpha",
};

export const updateGroup: Op<"updateGroup", UpdateGroupInput, Promise<void>> = {
  id: "updateGroup",
  method: "PUT",
  path: "groups/{group_id}.json",
  pathParams: ["group_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "group", siblings: [] },
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "alpha",
};

export const updateGroupViaPatch: Op<
  "updateGroupViaPatch",
  UpdateGroupViaPatchInput,
  Promise<void>
> = {
  id: "updateGroupViaPatch",
  method: "PATCH",
  path: "groups/{group_id}.json",
  pathParams: ["group_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "group", siblings: [] },
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "alpha",
};

export const deleteGroup: Op<"deleteGroup", DeleteGroupInput, Promise<void>> = {
  id: "deleteGroup",
  method: "DELETE",
  path: "groups/{group_id}.json",
  pathParams: ["group_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "idempotent",
  stability: "alpha",
};

export const addUserToGroup: Op<"addUserToGroup", AddUserToGroupInput, Promise<void>> = {
  id: "addUserToGroup",
  method: "POST",
  path: "groups/{group_id}/users.json",
  pathParams: ["group_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: null, siblings: ["user_id", "user_ids"] },
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "alpha",
};

export const removeUsersFromGroup: Op<
  "removeUsersFromGroup",
  RemoveUsersFromGroupInput,
  Promise<void>
> = {
  id: "removeUsersFromGroup",
  method: "DELETE",
  path: "groups/{group_id}/users.json",
  pathParams: ["group_id"],
  query: { user_ids: "brackets" },
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "empty" },
  includes: [],
  since: "7.0",
  until: null,
  safety: "idempotent",
  stability: "alpha",
};

export const removeUserFromGroup: Op<
  "removeUserFromGroup",
  RemoveUserFromGroupInput,
  Promise<void>
> = {
  id: "removeUserFromGroup",
  method: "DELETE",
  path: "groups/{group_id}/users/{user_id}.json",
  pathParams: ["group_id", "user_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "idempotent",
  stability: "alpha",
};

export const getCustomFields: Op<"getCustomFields", GetCustomFieldsInput, Listing<CustomField>> = {
  id: "getCustomFields",
  method: "GET",
  path: "custom_fields.json",
  pathParams: [],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "list", items: "custom_fields", paged: false },
  includes: [],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "alpha",
};

export const getSearch: Op<"getSearch", GetSearchInput, Listing<Search>> = {
  id: "getSearch",
  method: "GET",
  path: "search.json",
  pathParams: [],
  query: {
    q: "scalar",
    scope: "scalar",
    all_words: "scalar",
    titles_only: "scalar",
    issues: "scalar",
    news: "scalar",
    wiki_pages: "scalar",
    projects: "scalar",
    documents: "scalar",
    changesets: "scalar",
    messages: "scalar",
    open_issues: "scalar",
    attachments: "scalar",
  },
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "list", items: "results", paged: true },
  includes: [],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "alpha",
};

export const getSearchByProject: Op<
  "getSearchByProject",
  GetSearchByProjectInput,
  Listing<Search>
> = {
  id: "getSearchByProject",
  method: "GET",
  path: "projects/{project_id}/search.json",
  pathParams: ["project_id"],
  query: {
    q: "scalar",
    scope: "scalar",
    all_words: "scalar",
    titles_only: "scalar",
    issues: "scalar",
    news: "scalar",
    wiki_pages: "scalar",
    documents: "scalar",
    changesets: "scalar",
    messages: "scalar",
    open_issues: "scalar",
    attachments: "scalar",
    projects: "scalar",
  },
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "list", items: "results", paged: true },
  includes: [],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "alpha",
};

export const getFiles: Op<"getFiles", GetFilesInput, Listing<File>> = {
  id: "getFiles",
  method: "GET",
  path: "projects/{project_id}/files.json",
  pathParams: ["project_id"],
  query: { sort: "scalar" },
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "list", items: "files", paged: false },
  includes: [],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "alpha",
};

export const createFile: Op<"createFile", CreateFileInput, Promise<void>> = {
  id: "createFile",
  method: "POST",
  path: "projects/{project_id}/files.json",
  pathParams: ["project_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "file", siblings: [] },
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "alpha",
};

export const getMyAccount: Op<"getMyAccount", GetMyAccountInput, Promise<MyAccount>> = {
  id: "getMyAccount",
  method: "GET",
  path: "my/account.json",
  pathParams: [],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "item", unwrap: "user" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "alpha",
};

export const updateMyAccount: Op<"updateMyAccount", UpdateMyAccountInput, Promise<void>> = {
  id: "updateMyAccount",
  method: "PUT",
  path: "my/account.json",
  pathParams: [],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "user", siblings: ["pref"] },
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "alpha",
};

export const updateJournal: Op<"updateJournal", UpdateJournalInput, Promise<void>> = {
  id: "updateJournal",
  method: "PUT",
  path: "journals/{journal_id}.json",
  pathParams: ["journal_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "journal", siblings: [] },
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "alpha",
};

export const updateJournalViaPatch: Op<
  "updateJournalViaPatch",
  UpdateJournalViaPatchInput,
  Promise<void>
> = {
  id: "updateJournalViaPatch",
  method: "PATCH",
  path: "journals/{journal_id}.json",
  pathParams: ["journal_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "journal", siblings: [] },
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "alpha",
};

export const uploadAttachmentFile: Op<
  "uploadAttachmentFile",
  UploadAttachmentFileInput,
  Promise<{
    id: number;
    /**
     * Token for attaching the uploaded file. Redmine treats the token as invalid once the file has been attached.
     */
    token: string;
  }>
> = {
  id: "uploadAttachmentFile",
  method: "POST",
  path: "uploads.json",
  pathParams: [],
  query: { filename: "scalar", content_type: "scalar" },
  filters: {},
  customFieldFilters: false,
  body: { kind: "binary", key: "file" },
  response: { kind: "item", unwrap: "upload" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "alpha",
};

export const addRelatedIssue: Op<"addRelatedIssue", AddRelatedIssueInput, Promise<void>> = {
  id: "addRelatedIssue",
  method: "POST",
  path: "projects/{project_id}/repository/{repository_id}/revisions/{revision}/issues.json",
  pathParams: ["project_id", "repository_id", "revision"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: null, siblings: ["issue_id"] },
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "alpha",
};

export const removeRelatedIssue: Op<
  "removeRelatedIssue",
  RemoveRelatedIssueInput,
  Promise<void>
> = {
  id: "removeRelatedIssue",
  method: "DELETE",
  path: "projects/{project_id}/repository/{repository_id}/revisions/{revision}/issues/{issue_id}.json",
  pathParams: ["project_id", "repository_id", "revision", "issue_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "idempotent",
  stability: "alpha",
};

export const getWikiStartPage: Op<"getWikiStartPage", GetWikiStartPageInput, Promise<WikiPage>> = {
  id: "getWikiStartPage",
  method: "GET",
  path: "projects/{project_id}/wiki.json",
  pathParams: ["project_id"],
  query: { include: "csv", version: "scalar" },
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "item", unwrap: "wiki_page" },
  includes: ["attachments"],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "alpha",
};

export const addWatchers: Op<"addWatchers", AddWatchersInput, Promise<void>> = {
  id: "addWatchers",
  method: "POST",
  path: "watchers.json",
  pathParams: [],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: { kind: "json", envelope: "watcher", siblings: ["object_type", "object_id"] },
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "write",
  stability: "alpha",
};

export const removeWatcherFromResources: Op<
  "removeWatcherFromResources",
  RemoveWatcherFromResourcesInput,
  Promise<void>
> = {
  id: "removeWatcherFromResources",
  method: "DELETE",
  path: "watchers.json",
  pathParams: [],
  query: { object_type: "scalar", object_id: "brackets", user_id: "scalar" },
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "idempotent",
  stability: "alpha",
};

export const deleteTimeEntries: Op<"deleteTimeEntries", DeleteTimeEntriesInput, Promise<void>> = {
  id: "deleteTimeEntries",
  method: "DELETE",
  path: "time_entries/destroy.json",
  pathParams: [],
  query: { ids: "brackets" },
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "empty" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "idempotent",
  stability: "stable",
};

export const downloadAttachmentById: Op<
  "downloadAttachmentById",
  DownloadAttachmentByIdInput,
  Promise<Download>
> = {
  id: "downloadAttachmentById",
  method: "GET",
  path: "attachments/download/{attachment_id}.json",
  pathParams: ["attachment_id"],
  query: {},
  filters: {},
  customFieldFilters: false,
  body: null,
  response: { kind: "binary" },
  includes: [],
  since: "6.1",
  until: null,
  safety: "read",
  stability: "alpha",
};

type Ops = {
  readonly getIssues: typeof getIssues;
  readonly createIssue: typeof createIssue;
  readonly deleteIssues: typeof deleteIssues;
  readonly getIssue: typeof getIssue;
  readonly updateIssue: typeof updateIssue;
  readonly updateIssueViaPatch: typeof updateIssueViaPatch;
  readonly deleteIssue: typeof deleteIssue;
  readonly getIssuesByProject: typeof getIssuesByProject;
  readonly createIssueUnderProject: typeof createIssueUnderProject;
  readonly addWatcher: typeof addWatcher;
  readonly removeWatcher: typeof removeWatcher;
  readonly getProjects: typeof getProjects;
  readonly createProject: typeof createProject;
  readonly getProject: typeof getProject;
  readonly updateProject: typeof updateProject;
  readonly updateProjectViaPatch: typeof updateProjectViaPatch;
  readonly deleteProject: typeof deleteProject;
  readonly archiveProjectViaPost: typeof archiveProjectViaPost;
  readonly archiveProject: typeof archiveProject;
  readonly unarchiveProjectViaPost: typeof unarchiveProjectViaPost;
  readonly unarchiveProject: typeof unarchiveProject;
  readonly getMemberships: typeof getMemberships;
  readonly createMembership: typeof createMembership;
  readonly getMembership: typeof getMembership;
  readonly updateMembership: typeof updateMembership;
  readonly updateMembershipViaPatch: typeof updateMembershipViaPatch;
  readonly deleteMembership: typeof deleteMembership;
  readonly closeProjectViaPost: typeof closeProjectViaPost;
  readonly closeProject: typeof closeProject;
  readonly reopenProjectViaPost: typeof reopenProjectViaPost;
  readonly reopenProject: typeof reopenProject;
  readonly getUsers: typeof getUsers;
  readonly createUser: typeof createUser;
  readonly getUser: typeof getUser;
  readonly updateUser: typeof updateUser;
  readonly updateUserViaPatch: typeof updateUserViaPatch;
  readonly deleteUser: typeof deleteUser;
  readonly getCurrentUser: typeof getCurrentUser;
  readonly getTimeEntries: typeof getTimeEntries;
  readonly createTimeEntry: typeof createTimeEntry;
  readonly getTimeEntry: typeof getTimeEntry;
  readonly updateTimeEntry: typeof updateTimeEntry;
  readonly updateTimeEntryViaPatch: typeof updateTimeEntryViaPatch;
  readonly deleteTimeEntry: typeof deleteTimeEntry;
  readonly getTimeEntriesByProject: typeof getTimeEntriesByProject;
  readonly createTimeEntryUnderProject: typeof createTimeEntryUnderProject;
  readonly createTimeEntryUnderIssue: typeof createTimeEntryUnderIssue;
  readonly getNewsList: typeof getNewsList;
  readonly getNews: typeof getNews;
  readonly updateNews: typeof updateNews;
  readonly updateNewsViaPatch: typeof updateNewsViaPatch;
  readonly deleteNews: typeof deleteNews;
  readonly getNewsListByProject: typeof getNewsListByProject;
  readonly createNews: typeof createNews;
  readonly getIssueRelations: typeof getIssueRelations;
  readonly createIssueRelation: typeof createIssueRelation;
  readonly getIssueRelation: typeof getIssueRelation;
  readonly deleteIssueRelation: typeof deleteIssueRelation;
  readonly getVersionsByProject: typeof getVersionsByProject;
  readonly createVersion: typeof createVersion;
  readonly getVersion: typeof getVersion;
  readonly updateVersion: typeof updateVersion;
  readonly updateVersionViaPatch: typeof updateVersionViaPatch;
  readonly deleteVersion: typeof deleteVersion;
  readonly getWikiPages: typeof getWikiPages;
  readonly getWikiPage: typeof getWikiPage;
  readonly updateWikiPage: typeof updateWikiPage;
  readonly updateWikiPageViaPatch: typeof updateWikiPageViaPatch;
  readonly deleteWikiPage: typeof deleteWikiPage;
  readonly getWikiPageByVersion: typeof getWikiPageByVersion;
  readonly getQueries: typeof getQueries;
  readonly getAttachment: typeof getAttachment;
  readonly updateAttachmentViaPut: typeof updateAttachmentViaPut;
  readonly updateAttachment: typeof updateAttachment;
  readonly deleteAttachment: typeof deleteAttachment;
  readonly downloadAttachmentFile: typeof downloadAttachmentFile;
  readonly downloadThumbnail: typeof downloadThumbnail;
  readonly getIssueStatuses: typeof getIssueStatuses;
  readonly getTrackers: typeof getTrackers;
  readonly getIssueCategories: typeof getIssueCategories;
  readonly createIssueCategory: typeof createIssueCategory;
  readonly getIssuePriorities: typeof getIssuePriorities;
  readonly getTimeEntryActivities: typeof getTimeEntryActivities;
  readonly getDocumentCategories: typeof getDocumentCategories;
  readonly getIssueCategory: typeof getIssueCategory;
  readonly updateIssueCategory: typeof updateIssueCategory;
  readonly updateIssueCategoryViaPatch: typeof updateIssueCategoryViaPatch;
  readonly deleteIssueCategory: typeof deleteIssueCategory;
  readonly getRoles: typeof getRoles;
  readonly getRole: typeof getRole;
  readonly getGroups: typeof getGroups;
  readonly createGroup: typeof createGroup;
  readonly getGroup: typeof getGroup;
  readonly updateGroup: typeof updateGroup;
  readonly updateGroupViaPatch: typeof updateGroupViaPatch;
  readonly deleteGroup: typeof deleteGroup;
  readonly addUserToGroup: typeof addUserToGroup;
  readonly removeUsersFromGroup: typeof removeUsersFromGroup;
  readonly removeUserFromGroup: typeof removeUserFromGroup;
  readonly getCustomFields: typeof getCustomFields;
  readonly getSearch: typeof getSearch;
  readonly getSearchByProject: typeof getSearchByProject;
  readonly getFiles: typeof getFiles;
  readonly createFile: typeof createFile;
  readonly getMyAccount: typeof getMyAccount;
  readonly updateMyAccount: typeof updateMyAccount;
  readonly updateJournal: typeof updateJournal;
  readonly updateJournalViaPatch: typeof updateJournalViaPatch;
  readonly uploadAttachmentFile: typeof uploadAttachmentFile;
  readonly addRelatedIssue: typeof addRelatedIssue;
  readonly removeRelatedIssue: typeof removeRelatedIssue;
  readonly getWikiStartPage: typeof getWikiStartPage;
  readonly addWatchers: typeof addWatchers;
  readonly removeWatcherFromResources: typeof removeWatcherFromResources;
  readonly deleteTimeEntries: typeof deleteTimeEntries;
  readonly downloadAttachmentById: typeof downloadAttachmentById;
};

export const ops: Ops = {
  getIssues,
  createIssue,
  deleteIssues,
  getIssue,
  updateIssue,
  updateIssueViaPatch,
  deleteIssue,
  getIssuesByProject,
  createIssueUnderProject,
  addWatcher,
  removeWatcher,
  getProjects,
  createProject,
  getProject,
  updateProject,
  updateProjectViaPatch,
  deleteProject,
  archiveProjectViaPost,
  archiveProject,
  unarchiveProjectViaPost,
  unarchiveProject,
  getMemberships,
  createMembership,
  getMembership,
  updateMembership,
  updateMembershipViaPatch,
  deleteMembership,
  closeProjectViaPost,
  closeProject,
  reopenProjectViaPost,
  reopenProject,
  getUsers,
  createUser,
  getUser,
  updateUser,
  updateUserViaPatch,
  deleteUser,
  getCurrentUser,
  getTimeEntries,
  createTimeEntry,
  getTimeEntry,
  updateTimeEntry,
  updateTimeEntryViaPatch,
  deleteTimeEntry,
  getTimeEntriesByProject,
  createTimeEntryUnderProject,
  createTimeEntryUnderIssue,
  getNewsList,
  getNews,
  updateNews,
  updateNewsViaPatch,
  deleteNews,
  getNewsListByProject,
  createNews,
  getIssueRelations,
  createIssueRelation,
  getIssueRelation,
  deleteIssueRelation,
  getVersionsByProject,
  createVersion,
  getVersion,
  updateVersion,
  updateVersionViaPatch,
  deleteVersion,
  getWikiPages,
  getWikiPage,
  updateWikiPage,
  updateWikiPageViaPatch,
  deleteWikiPage,
  getWikiPageByVersion,
  getQueries,
  getAttachment,
  updateAttachmentViaPut,
  updateAttachment,
  deleteAttachment,
  downloadAttachmentFile,
  downloadThumbnail,
  getIssueStatuses,
  getTrackers,
  getIssueCategories,
  createIssueCategory,
  getIssuePriorities,
  getTimeEntryActivities,
  getDocumentCategories,
  getIssueCategory,
  updateIssueCategory,
  updateIssueCategoryViaPatch,
  deleteIssueCategory,
  getRoles,
  getRole,
  getGroups,
  createGroup,
  getGroup,
  updateGroup,
  updateGroupViaPatch,
  deleteGroup,
  addUserToGroup,
  removeUsersFromGroup,
  removeUserFromGroup,
  getCustomFields,
  getSearch,
  getSearchByProject,
  getFiles,
  createFile,
  getMyAccount,
  updateMyAccount,
  updateJournal,
  updateJournalViaPatch,
  uploadAttachmentFile,
  addRelatedIssue,
  removeRelatedIssue,
  getWikiStartPage,
  addWatchers,
  removeWatcherFromResources,
  deleteTimeEntries,
  downloadAttachmentById,
};
