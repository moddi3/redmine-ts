// Generated from spec/redmine-openapi/*.yaml by `vp run gen`. Do not edit.

import type { UploadEntry } from "../core/files.ts";
import type { JournalProof } from "../core/journals.ts";
import type { Cond, ListInput } from "../core/listing.ts";
import type { CustomFieldValues, CustomFields, Pref } from "./schemas.ts";

export type GetIssuesInclude = "attachments" | "relations";

/**
 * Filters keyed by Redmine filter name. A value or an array means equals any of them. An object with one operator picks another comparison: {not: value or array}, {gte: value}, {lte: value}, {between: [from, to]}, {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value. Every filter also takes {raw: "..."} in Redmine's own syntax, such as a relative date. Dates are YYYY-MM-DD. Timestamps are UTC to the second, such as 2026-10-31T08:00:00Z. A lower bound on a time also matches the second before it.
 */
export interface GetIssuesWhere {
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
   * Filter by project. One id or identifier also matches subprojects by default; two or more ids do not, and {not: id} excludes only that project. An identifier works only alone.
   * Value: id, `mine` for projects where current user is a member, `bookmarks` for bookmarked projects.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal)
   * Special values: `mine` (projects where current user is a member), `bookmarks` (bookmarked projects)
   * Examples: `1|2`, `mine`, `!mine`
   */
  project_id?: Cond<string | number, "not">;
  /**
   * Filter by subproject. Needs one project_id.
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
   * Filter by category. Needs one project_id.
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
   * Filter by project status. Ignored next to one `project_id` without subprojects.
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

export interface GetIssuesInput<
  I extends GetIssuesInclude = GetIssuesInclude,
> extends ListInput<GetIssuesWhere> {
  /**
   * List of associated data to include for each issue.
   * Values: `attachments` (file attachments), `relations` (issue relations)
   */
  include?: ReadonlyArray<I>;
  /**
   * ID of a saved query of this list type. Its filters and sort order apply, and `sort` overrides the order. Next to it, `where` may hold only a `project_id` of one project, which a project's saved query needs.
   */
  query_id?: number;
}

export type CreateIssueInclude = "attachments" | "watchers";

export interface CreateIssueInput<I extends CreateIssueInclude = CreateIssueInclude> {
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
  project_id: number | string;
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

export interface DeleteIssuesInput {
  /**
   * IDs of the records to delete.
   */
  ids: ReadonlyArray<number>;
  /**
   * How to handle time entries on the deleted issues: `destroy` (default) deletes them, `nullify` keeps them without an issue when the time-tracking settings allow it, and `reassign` moves them to `reassign_to_id`. Redmine uses this option when the selected issues have positive total spent time.
   */
  todo?: "destroy" | "nullify" | "reassign";
  /**
   * Destination issue ID for `todo=reassign`. The destination must not be one of the issues being deleted and must belong to the same project as the time entries being moved.
   */
  reassign_to_id?: number;
}

export type GetIssueInclude =
  | "children"
  | "attachments"
  | "relations"
  | "changesets"
  | "journals"
  | "watchers"
  | "allowed_statuses";

export interface GetIssueInput<I extends GetIssueInclude = GetIssueInclude> {
  issue_id: number;
  /**
   * List of associated data to include in the response.
   * Values: `children` (child issues and their descendants, limited to issues visible to the current user), `attachments` (file attachments), `relations` (issue relations), `changesets` (associated VCS changesets), `journals` (change history and notes), `watchers` (users watching the issue), `allowed_statuses` (status transitions available for the current user)
   * The `children` field is omitted for leaf issues. For non-leaf issues, it may be empty when none of their children are visible.
   */
  include?: ReadonlyArray<I>;
}

export interface UpdateIssueInput {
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
   * Assignee ID. Use `me` to assign the issue to the current user. Send `null` or `""` to clear it. The client sends `""` in place of `null`.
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
  /**
   * The newest journal the caller saw, by id, or 0 for none. The client first reads the issue's journals with
   * the same options and refuses with kind "conflict", sending nothing, when a journal has a higher id or when
   * `last_journal_id` names no journal of the issue that this user can see. Not sent to Redmine.
   */
  expect?: JournalProof;
}

export interface DeleteIssueInput {
  issue_id: number;
  /**
   * How to handle time entries on the deleted issues: `destroy` (default) deletes them, `nullify` keeps them without an issue when the time-tracking settings allow it, and `reassign` moves them to `reassign_to_id`. Redmine uses this option when the selected issues have positive total spent time.
   */
  todo?: "destroy" | "nullify" | "reassign";
  /**
   * Destination issue ID for `todo=reassign`. The destination must not be one of the issues being deleted and must belong to the same project as the time entries being moved.
   */
  reassign_to_id?: number;
}

export interface AddWatcherInput {
  issue_id: number;
  user_id?: number;
  user_ids?: Array<number>;
}

export interface RemoveWatcherInput {
  issue_id: number;
  user_id: number;
}

export type GetProjectsInclude =
  | "trackers"
  | "issue_categories"
  | "time_entry_activities"
  | "enabled_modules"
  | "issue_custom_fields";

/**
 * Filters keyed by Redmine filter name. A value or an array means equals any of them. An object with one operator picks another comparison: {not: value or array}, {gte: value}, {lte: value}, {between: [from, to]}, {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value. Every filter also takes {raw: "..."} in Redmine's own syntax, such as a relative date. Dates are YYYY-MM-DD. Timestamps are UTC to the second, such as 2026-10-31T08:00:00Z. A lower bound on a time also matches the second before it.
 */
export interface GetProjectsWhere {
  /**
   * Filter by project status.
   * Value: `1` for active, `5` for closed.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal)
   * Values: `1` (active), `5` (closed)
   * Examples: `1`, `1|5`, `!1`
   */
  status?: Cond<string | number, "not">;
  /**
   * Filter by project ID.
   * Value: id, `mine` for projects where current user is a member, `bookmarks` for bookmarked projects.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal)
   * Special values: `mine` (projects where current user is a member), `bookmarks` (bookmarked projects)
   * Examples: `1|2|3`, `mine`, `!mine`, `mine|bookmarks`
   */
  id?: Cond<string | number, "not">;
  /**
   * Filter by project name.
   * Value: text.
   * Accepts a value, an array meaning any of them, or one of {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value`
   * For exact matching, omit the operator and separate multiple values with pipes (`|`). Redmine treats a leading `=` as text.
   * Operators: `~` (contains), `!~` (not contains), `*~` (contains any word), `^` (starts with), `$` (ends with), `*` (any), `!*` (none)
   * Examples: `~keyword`, `^prefix`
   */
  name?: Cond<string | number, "text" | "presence">;
  /**
   * Filter by project description.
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
   * Filter by parent project.
   * Value: id, `mine` for projects where current user is a member, `bookmarks` for bookmarked projects.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal), `*` (any, i.e. is a subproject), `!*` (none, i.e. is a root project)
   * Special values: `mine` (projects where current user is a member), `bookmarks` (bookmarked projects)
   * Examples: `1|2`, `mine`, `*`, `!*`
   */
  parent_id?: Cond<string | number, "not" | "presence">;
  /**
   * Filter by public/private status.
   * Value: `1` for public, `0` for private.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value`
   * Operators: `=` (default), `!` (not equal)
   * Values: `1` (public), `0` (private)
   * Examples: `1`, `!1`
   */
  is_public?: Cond<string | number, "not">;
  /**
   * Filter by creation date or timestamp.
   * Value: date.
   * Accepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value` or a standalone operator such as `t`
   * Operators: `=` (on a date or timestamp, default), `>=` (on or after), `<=` (on or before), `><` (between, pipe-separated), `t` (today), `ld` (yesterday), `w` (this week), `lw` (last week), `l2w` (last 2 weeks), `m` (this month), `lm` (last month), `y` (this year), `t-` (n days ago), `>t-` (on or after n days ago), `<t-` (on or before n days ago), `><t-` (from n days ago through today), `*` (any), `!*` (none)
   * A timestamp lower bound can also match values less than one second before the specified time.
   * Examples: `>=2024-01-01`, `>=2024-01-01T08:00:00Z`, `><2024-01-01|2024-12-31`, `t`, `>t-7`, `lm`
   */
  created_on?: Cond<string | number, "range" | "presence">;
  /**
   * Filter by last update date or timestamp.
   * Value: date.
   * Accepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value` or a standalone operator such as `t`
   * Operators: `=` (on a date or timestamp, default), `>=` (on or after), `<=` (on or before), `><` (between, pipe-separated), `t` (today), `ld` (yesterday), `w` (this week), `lw` (last week), `l2w` (last 2 weeks), `m` (this month), `lm` (last month), `y` (this year), `t-` (n days ago), `>t-` (on or after n days ago), `<t-` (on or before n days ago), `><t-` (from n days ago through today), `*` (any), `!*` (none)
   * A timestamp lower bound can also match values less than one second before the specified time.
   * Examples: `>=2024-01-01`, `>=2024-01-01T08:00:00Z`, `><2024-01-01|2024-12-31`, `t`, `>t-7`, `lm`
   */
  updated_on?: Cond<string | number, "range" | "presence">;
  /**
   * Custom field by id, such as `cf_12`. Its format decides the operators.
   * Value: per the field's format.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {gte: value}, {lte: value}, {between: [from, to]}, {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   */
  [field: `cf_${number}`]: Cond<string | number, "not" | "range" | "text" | "presence">;
}

export interface GetProjectsInput<
  I extends GetProjectsInclude = GetProjectsInclude,
> extends ListInput<GetProjectsWhere> {
  /**
   * List of associations to include for each project in the response.
   * The `trackers`, `issue_categories`, and `issue_custom_fields` fields require the View issues permission for the project.
   * The `time_entry_activities` field requires the View spent time permission for the project.
   * An association that meets the inclusion conditions appears as an empty array when it has no entries.
   */
  include?: ReadonlyArray<I>;
  /**
   * ID of a saved query of this list type. Its filters and sort order apply, and `sort` overrides the order. Next to it, `where` must be empty.
   */
  query_id?: number;
}

export type CreateProjectInclude =
  | "trackers"
  | "issue_categories"
  | "time_entry_activities"
  | "enabled_modules"
  | "issue_custom_fields";

export interface CreateProjectInput<I extends CreateProjectInclude = CreateProjectInclude> {
  /**
   * List of associations to include for each project in the response.
   * The `trackers`, `issue_categories`, and `issue_custom_fields` fields require the View issues permission for the project.
   * The `time_entry_activities` field requires the View spent time permission for the project.
   * An association that meets the inclusion conditions appears as an empty array when it has no entries.
   */
  include?: ReadonlyArray<I>;
  name: string;
  /**
   * Project identifier. If sequential project identifiers are enabled, Redmine generates an identifier when this field is omitted; otherwise this field is required.
   */
  identifier?: string;
  description?: string | null;
  homepage?: string | null;
  /**
   * Non-administrators can set this field only when the default role for new projects grants the Set project public or private permission.
   */
  is_public?: boolean;
  parent_id?: number | null;
  /**
   * Inherit members from the parent project. Applies only to subprojects (`parent_id` is set). Non-administrators can set this field only when the default role for new projects grants the Manage members permission.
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
   * Non-administrators can set this field only when the default role for new projects grants the Select project modules permission.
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

export type GetProjectInclude =
  | "trackers"
  | "issue_categories"
  | "time_entry_activities"
  | "enabled_modules"
  | "issue_custom_fields";

export interface GetProjectInput<I extends GetProjectInclude = GetProjectInclude> {
  project_id: number | string;
  /**
   * List of associations to include for each project in the response.
   * The `trackers`, `issue_categories`, and `issue_custom_fields` fields require the View issues permission for the project.
   * The `time_entry_activities` field requires the View spent time permission for the project.
   * An association that meets the inclusion conditions appears as an empty array when it has no entries.
   */
  include?: ReadonlyArray<I>;
}

export interface UpdateProjectInput {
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

export interface DeleteProjectInput {
  project_id: number | string;
}

export interface ArchiveProjectInput {
  project_id: number | string;
}

export interface UnarchiveProjectInput {
  project_id: number | string;
}

export interface GetMembershipsInput extends ListInput<never> {
  project_id: number | string;
}

export interface CreateMembershipInput {
  project_id: number | string;
  user_id?: number;
  role_ids: Array<number>;
  user_ids?: Array<number>;
}

export interface GetMembershipInput {
  membership_id: number;
}

export interface UpdateMembershipInput {
  membership_id: number;
  /**
   * Replaces the roles that the current user can manage. Inherited roles are preserved. If the update leaves no roles, the membership is removed and the response is 422.
   */
  role_ids: Array<number>;
}

export interface DeleteMembershipInput {
  membership_id: number;
}

export interface CloseProjectInput {
  project_id: number | string;
}

export interface ReopenProjectInput {
  project_id: number | string;
}

export type GetUsersInclude = "auth_source";

/**
 * Filters keyed by Redmine filter name. A value or an array means equals any of them. An object with one operator picks another comparison: {not: value or array}, {gte: value}, {lte: value}, {between: [from, to]}, {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value. Every filter also takes {raw: "..."} in Redmine's own syntax, such as a relative date. Dates are YYYY-MM-DD. Timestamps are UTC to the second, such as 2026-10-31T08:00:00Z. A lower bound on a time also matches the second before it.
 */
export interface GetUsersWhere {
  /**
   * Filter by user status.
   * Value: `1` for active, `2` for registered, `3` for locked.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal), `*` (any), `!*` (none)
   * Values: `1` (active), `2` (registered), `3` (locked)
   * Examples: `1`, `1|2`, `!3`
   */
  status?: Cond<string | number, "not" | "presence">;
  /**
   * Filter by authentication source.
   * Value: id.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal), `*` (any), `!*` (none)
   * Examples: `1`, `!1`
   */
  auth_source_id?: Cond<string | number, "not" | "presence">;
  /**
   * Filter by two-factor authentication scheme.
   * Value: scheme name, such as `totp`.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal), `*` (any), `!*` (none)
   * Only available when two-factor authentication is enabled in Redmine settings.
   */
  twofa_scheme?: Cond<string | number, "not" | "presence">;
  /**
   * Filter by login.
   * Value: text.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value`
   * Operators: `=` (equality, default), `~` (contains), `*~` (contains any word), `!~` (does not contain), `!` (not equal), `^` (starts with), `$` (ends with), `*` (any), `!*` (none)
   * Examples: `~admin`, `^john`
   */
  login?: Cond<string | number, "not" | "text" | "presence">;
  /**
   * Filter by first name.
   * Value: text.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value`
   * Operators: `=` (equality, default), `~` (contains), `*~` (contains any word), `!~` (does not contain), `!` (not equal), `^` (starts with), `$` (ends with), `*` (any), `!*` (none)
   * Examples: `~John`, `=John`
   */
  firstname?: Cond<string | number, "not" | "text" | "presence">;
  /**
   * Filter by last name.
   * Value: text.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value`
   * Operators: `=` (equality, default), `~` (contains), `*~` (contains any word), `!~` (does not contain), `!` (not equal), `^` (starts with), `$` (ends with), `*` (any), `!*` (none)
   * Examples: `~Doe`, `=Doe`
   */
  lastname?: Cond<string | number, "not" | "text" | "presence">;
  /**
   * Filter by email address.
   * Value: text.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value`
   * Operators: `=` (equality, default), `~` (contains), `*~` (contains any word), `!~` (does not contain), `!` (not equal), `^` (starts with), `$` (ends with), `*` (any), `!*` (none)
   * Examples: `~example.com`, `$@example.com`
   */
  mail?: Cond<string | number, "not" | "text" | "presence">;
  /**
   * Filter by creation date or timestamp.
   * Value: date.
   * Accepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value` or a standalone operator such as `t`
   * Operators: `=` (on a date or timestamp, default), `>=` (on or after), `<=` (on or before), `><` (between, pipe-separated), `>t-` (on or after n days ago), `<t-` (on or before n days ago), `><t-` (from n days ago through today), `t-` (n days ago), `t` (today), `ld` (yesterday), `w` (this week), `lw` (last week), `l2w` (last 2 weeks), `m` (this month), `lm` (last month), `y` (this year), `*` (any), `!*` (none)
   * A timestamp lower bound can also match values less than one second before the specified time.
   * Examples: `>=2024-01-01`, `>=2024-01-01T08:00:00Z`, `>t-30`, `lm`
   */
  created_on?: Cond<string | number, "range" | "presence">;
  /**
   * Filter by last login date or timestamp.
   * Value: date.
   * Accepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value` or a standalone operator such as `t`
   * Operators: `=` (on a date or timestamp, default), `>=` (on or after), `<=` (on or before), `><` (between, pipe-separated), `>t-` (on or after n days ago), `<t-` (on or before n days ago), `><t-` (from n days ago through today), `t-` (n days ago), `t` (today), `ld` (yesterday), `w` (this week), `lw` (last week), `l2w` (last 2 weeks), `m` (this month), `lm` (last month), `y` (this year), `*` (any), `!*` (none)
   * A timestamp lower bound can also match values less than one second before the specified time.
   * Examples: `>=2024-01-01`, `>=2024-01-01T08:00:00Z`, `>t-30`, `!*`
   */
  last_login_on?: Cond<string | number, "range" | "presence">;
  /**
   * Filter by whether the user is an administrator.
   * Value: `1` for admin, `0` for non-admin.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value`
   * Operators: `=` (default), `!` (not equal)
   * Values: `1` (admin), `0` (non-admin)
   * Examples: `1`, `!1`
   */
  admin?: Cond<string | number, "not">;
  /**
   * Filter by group membership.
   * Value: group id.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal), `*` (any), `!*` (none)
   * Examples: `1|2`, `!3`, `*`
   */
  is_member_of_group?: Cond<string | number, "not" | "presence">;
  /**
   * Custom field by id, such as `cf_12`. Its format decides the operators.
   * Value: per the field's format.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {gte: value}, {lte: value}, {between: [from, to]}, {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   */
  [field: `cf_${number}`]: Cond<string | number, "not" | "range" | "text" | "presence">;
}

export interface GetUsersInput<
  I extends GetUsersInclude = GetUsersInclude,
> extends ListInput<GetUsersWhere> {
  /**
   * List of associated data to include for each user.
   * Values: `auth_source` (authentication source information)
   */
  include?: ReadonlyArray<I>;
  /**
   * Search for a substring in the user's name, login, or email address.
   * Redmine treats an operator prefix such as `~` or `!` as part of the search text.
   * With `query_id`, Redmine applies this search and replaces any saved `name` filter.
   * Examples: `john`, `admin`
   */
  name?: string;
  /**
   * Filter by group membership using one group ID. Redmine applies the ID as an `=` filter on `is_member_of_group`.
   * This shortcut replaces any `is_member_of_group` filter in the request or saved query.
   */
  group_id?: string;
  /**
   * ID of a saved query of this list type. Its filters and sort order apply, and `sort` overrides the order. Next to it, `where` must be empty.
   */
  query_id?: number;
}

export type CreateUserInclude = "groups" | "auth_source";

export interface CreateUserInput<I extends CreateUserInclude = CreateUserInclude> {
  /**
   * List of user associations to include in the 201 response.
   * Use `groups` for group memberships and `auth_source` for an external authentication source assigned to the user.
   */
  include?: ReadonlyArray<I>;
  login: string;
  admin?: boolean;
  password?: string;
  firstname: string;
  lastname: string;
  mail: string;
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
   * Set to true to send an account information email to the user. Not stored; only triggers email delivery.
   */
  send_information?: boolean;
  pref?: Pref;
}

export type GetUserInclude = "memberships" | "groups" | "auth_source";

export interface GetUserInput<I extends GetUserInclude = GetUserInclude> {
  user_id: number;
  /**
   * List of associated data to include in the response.
   * Values: `memberships` (project memberships with roles, limited to projects visible to the current user), `groups` (groups the user belongs to), `auth_source` (authentication source information)
   */
  include?: ReadonlyArray<I>;
}

export interface UpdateUserInput {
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

export interface DeleteUserInput {
  user_id: number;
}

export type GetCurrentUserInclude = "memberships" | "groups" | "auth_source";

export interface GetCurrentUserInput<I extends GetCurrentUserInclude = GetCurrentUserInclude> {
  /**
   * List of associated data to include in the response.
   * Values: `memberships` (project memberships with roles, limited to projects visible to the current user), `groups` (groups the user belongs to), `auth_source` (authentication source information)
   */
  include?: ReadonlyArray<I>;
}

/**
 * Filters keyed by Redmine filter name. A value or an array means equals any of them. An object with one operator picks another comparison: {not: value or array}, {gte: value}, {lte: value}, {between: [from, to]}, {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value. Every filter also takes {raw: "..."} in Redmine's own syntax, such as a relative date. Dates are YYYY-MM-DD.
 */
export interface GetTimeEntriesWhere {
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
   * Filter by project. One id or identifier also matches subprojects by default; two or more ids do not, and {not: id} excludes only that project. An identifier works only alone.
   * Value: id, `mine` for projects where current user is a member, `bookmarks` for bookmarked projects.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal)
   * Special values: `mine` (projects where current user is a member), `bookmarks` (bookmarked projects)
   * Examples: `1|2`, `mine`, `!mine`
   */
  project_id?: Cond<string | number, "not">;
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
   * Filter by subproject. Needs one project_id.
   * Value: id.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal), `*` (any), `!*` (selected project only)
   * Examples: `1|2`, `*`, `!*`
   * Available only when `project_id` selects a project with subprojects.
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
   * Filter by the issue's category. Needs one project_id.
   * Value: id.
   * Accepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine's own syntax, such as a relative date.
   *
   * `raw` takes Redmine's own syntax:
   * Format: `[operator]value[|value2|...]`
   * Operators: `=` (default), `!` (not equal), `*` (any), `!*` (none)
   * Examples: `1|2`, `!*`
   * Available only when `project_id` selects a project.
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
   * Filter by project status. Ignored next to one `project_id` without subprojects.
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

export interface GetTimeEntriesInput extends ListInput<GetTimeEntriesWhere> {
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
   * ID of a saved query of this list type. Its filters and sort order apply, and `sort` overrides the order. Next to it, `where` may hold only a `project_id` of one project, which a project's saved query needs, and the client refuses `from` and `to`, which Redmine ignores.
   */
  query_id?: number;
}

export interface CreateTimeEntryInput {
  issue_id?: number;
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

export interface GetTimeEntryInput {
  time_entry_id: number;
}

export interface UpdateTimeEntryInput {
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

export interface DeleteTimeEntryInput {
  time_entry_id: number;
}

export interface GetNewsListInput extends ListInput<never> {
  /**
   * Project ID or identifier limiting news to that project.
   */
  project_id?: number | string;
}

export type GetNewsInclude = "attachments" | "comments";

export interface GetNewsInput<I extends GetNewsInclude = GetNewsInclude> {
  news_id: number;
  /**
   * List of associated data to include in the response.
   * Values: `attachments` (file attachments), `comments` (comments/replies on the news item)
   */
  include?: ReadonlyArray<I>;
}

export interface UpdateNewsInput {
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

export interface DeleteNewsInput {
  news_id: number;
}

export interface GetNewsListByProjectInput extends ListInput<never> {
  project_id: number | string;
}

export interface CreateNewsInput {
  project_id: number | string;
  title: string;
  summary?: string | null;
  description: string;
  /**
   * Files to attach, in order. An entry is an UploadRef from `attachments.upload`, or
   * `{ file, filename, content_type?, description? }`, which the call uploads first, one file at a time.
   * After a failure, `RedmineError.uploads` holds the entries to retry with.
   */
  uploads?: Array<UploadEntry>;
}

export interface GetIssueRelationsInput extends ListInput<never> {
  issue_id: number;
}

export interface CreateIssueRelationInput {
  issue_id: number;
  /**
   * One target issue ID, comma-separated IDs, or an array of IDs. Redmine creates relations in the supplied order. On success, the response contains the last relation created. If creating a later relation fails, previously created relations can remain.
   */
  issue_to_id: number | string | Array<number | string>;
  /**
   * Type of relation from this issue to the target issue.
   * Values: `relates` (related to), `duplicates` (this duplicates target), `duplicated` (this is duplicated by target), `blocks` (this blocks target), `blocked` (this is blocked by target), `precedes` (this must finish before target starts), `follows` (this must start after target finishes), `copied_to` (this was copied to target), `copied_from` (this was copied from target)
   */
  relation_type?:
    | "relates"
    | "duplicates"
    | "duplicated"
    | "blocks"
    | "blocked"
    | "precedes"
    | "follows"
    | "copied_to"
    | "copied_from";
  /**
   * Number of days of delay for `precedes`/`follows` relations. Ignored for other relation types.
   */
  delay?: number | null;
}

export interface GetIssueRelationInput {
  issue_relation_id: number;
}

export interface DeleteIssueRelationInput {
  issue_relation_id: number;
}

export interface GetVersionsByProjectInput extends ListInput<never> {
  project_id: number | string;
}

export interface CreateVersionInput {
  project_id: number | string;
  name: string;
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

export interface GetVersionInput {
  version_id: number;
}

export interface UpdateVersionInput {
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

export interface DeleteVersionInput {
  version_id: number;
}

export interface GetWikiPagesInput extends ListInput<never> {
  project_id: number | string;
}

export type GetWikiPageInclude = "attachments";

export interface GetWikiPageInput<I extends GetWikiPageInclude = GetWikiPageInclude> {
  project_id: number | string;
  wiki_page_title: string;
  /**
   * List of associated data to include in the response.
   * Values: `attachments` (file attachments)
   */
  include?: ReadonlyArray<I>;
  /**
   * Historical content version. Supply `version` again when following a redirect, or use the versioned page path to retain the version in the redirect URL.
   */
  version?: number;
}

export type UpdateWikiPageInclude = "attachments";

export interface UpdateWikiPageInput<I extends UpdateWikiPageInclude = UpdateWikiPageInclude> {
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

export interface DeleteWikiPageInput {
  project_id: number | string;
  wiki_page_title: string;
}

export type GetWikiPageByVersionInclude = "attachments";

export interface GetWikiPageByVersionInput<
  I extends GetWikiPageByVersionInclude = GetWikiPageByVersionInclude,
> {
  project_id: number | string;
  wiki_page_title: string;
  version_id: number;
  /**
   * List of associated data to include in the response.
   * Values: `attachments` (file attachments)
   */
  include?: ReadonlyArray<I>;
}

export interface GetQueriesInput extends ListInput<never> {
  /**
   * Saved-query type to list. Defaults to `IssueQuery`. Results are limited by query visibility and administrator permissions.
   */
  type?: "IssueQuery" | "TimeEntryQuery" | "ProjectQuery" | "UserQuery" | "ProjectAdminQuery";
}

export interface GetAttachmentInput {
  attachment_id: number;
}

export interface UpdateAttachmentInput {
  attachment_id: number;
  filename?: string;
  content_type?: string;
  description?: string;
}

export interface DeleteAttachmentInput {
  attachment_id: number;
}

export type GetIssueStatusesInput = ListInput<never>;

export type GetTrackersInput = ListInput<never>;

export interface GetIssueCategoriesInput extends ListInput<never> {
  project_id: number | string;
}

export interface CreateIssueCategoryInput {
  project_id: number | string;
  name: string;
  assigned_to_id?: number;
}

export type GetIssuePrioritiesInput = ListInput<never>;

export type GetTimeEntryActivitiesInput = ListInput<never>;

export type GetDocumentCategoriesInput = ListInput<never>;

export interface GetIssueCategoryInput {
  issue_category_id: number;
}

export interface UpdateIssueCategoryInput {
  issue_category_id: number;
  name?: string;
  assigned_to_id?: number;
}

export interface DeleteIssueCategoryInput {
  issue_category_id: number;
  /**
   * ID of another issue category to reassign issues to before deleting this category.
   * If the category has associated issues and this parameter is not provided, the issues will have their category unset.
   */
  reassign_to_id?: number;
}

export type GetRolesInput = ListInput<never>;

export interface GetRoleInput {
  role_id: number;
}

export interface GetGroupsInput extends ListInput<never> {
  /**
   * Include built-in groups (e.g., "Anonymous", "Non member") in the response.
   * Set to `1` to include built-in groups. Without this parameter, only user-created groups are returned.
   */
  builtin?: "1";
}

export type CreateGroupInclude = "users" | "memberships";

export interface CreateGroupInput<I extends CreateGroupInclude = CreateGroupInclude> {
  /**
   * List of associated data to include in the response.
   * Use `users` to include group members and `memberships` to include project memberships with roles. Redmine includes memberships only for projects the current user can view.
   */
  include?: ReadonlyArray<I>;
  name: string;
  /**
   * User IDs to add as members of this group.
   */
  user_ids?: Array<number>;
  /**
   * Require two-factor authentication for all members of this group.
   */
  twofa_required?: boolean;
  custom_fields?: CustomFields;
  custom_field_values?: CustomFieldValues;
}

export type GetGroupInclude = "users" | "memberships";

export interface GetGroupInput<I extends GetGroupInclude = GetGroupInclude> {
  group_id: number;
  /**
   * List of associated data to include in the response.
   * Use `users` to include group members and `memberships` to include project memberships with roles. Redmine includes memberships only for projects the current user can view.
   */
  include?: ReadonlyArray<I>;
}

export interface UpdateGroupInput {
  group_id: number;
  name?: string;
  user_ids?: Array<number>;
  twofa_required?: boolean;
  custom_fields?: CustomFields;
  custom_field_values?: CustomFieldValues;
}

export interface DeleteGroupInput {
  group_id: number;
}

export interface AddUserToGroupInput {
  group_id: number;
  user_id?: number;
  user_ids?: Array<number>;
}

export interface RemoveUsersFromGroupInput {
  group_id: number;
  user_ids: ReadonlyArray<number>;
}

export interface RemoveUserFromGroupInput {
  group_id: number;
  user_id: number;
}

export type GetCustomFieldsInput = ListInput<never>;

export interface GetSearchInput extends ListInput<never> {
  /**
   * Search query split into at most five unique tokens; quoted phrases form one token. Non-Han tokens need at least two characters, while a Han character can be a token. If the query is omitted or has no usable tokens, the result is empty and `total_count` is 0, where Redmine sends `null`. By default, all tokens must match; use `all_words` to allow any token to match.
   */
  q?: string;
  /**
   * Search scope.
   * Values: `all` (all projects), `my_projects` (projects where current user is a member), `bookmarks` (bookmarked projects), `subprojects` (include subprojects, only effective for project-scoped search)
   */
  scope?: "all" | "my_projects" | "bookmarks" | "subprojects";
  /**
   * Require all words to match. Default is `true` (all words must match).
   * Set to empty string to disable (any word matches). Any non-empty value enables this option.
   */
  all_words?: string;
  /**
   * Search titles only. Default is `false`.
   * Any non-empty value enables this option.
   */
  titles_only?: string;
  /**
   * Include issues in search results. Any non-empty value enables this search type.
   * If no search type parameters are specified, all types are searched.
   */
  issues?: 1;
  /**
   * Include news in search results. Any non-empty value enables this search type.
   * If no search type parameters are specified, all types are searched.
   */
  news?: 1;
  /**
   * Include wiki pages in search results. Any non-empty value enables this search type.
   * If no search type parameters are specified, all types are searched.
   */
  wiki_pages?: 1;
  /**
   * Include matching projects when the effective scope covers multiple projects or is global. Any non-empty value enables project results. If no search types are specified, all available types are searched.
   */
  projects?: 1;
  /**
   * Include documents in search results. Any non-empty value enables this search type.
   * If no search type parameters are specified, all types are searched.
   */
  documents?: 1;
  /**
   * Include changesets in search results. Any non-empty value enables this search type.
   * If no search type parameters are specified, all types are searched.
   */
  changesets?: 1;
  /**
   * Include forum messages in search results. Any non-empty value enables this search type.
   * If no search type parameters are specified, all types are searched.
   */
  messages?: 1;
  /**
   * Only return open issues. Default is `false`.
   * Any non-empty value enables this option.
   */
  open_issues?: string;
  /**
   * Search attachment metadata (filenames and descriptions) associated with searchable records; file contents are not searched. `0` (default) searches record fields only, `1` searches record fields and attachment metadata, and `only` searches attachment metadata only. If `titles_only` is enabled, attachment metadata is searched only when this parameter is `only`.
   */
  attachments?: "0" | "1" | "only";
}

export interface GetSearchByProjectInput extends ListInput<never> {
  project_id: number | string;
  /**
   * Search query split into at most five unique tokens; quoted phrases form one token. Non-Han tokens need at least two characters, while a Han character can be a token. If the query is omitted or has no usable tokens, the result is empty and `total_count` is 0, where Redmine sends `null`. By default, all tokens must match; use `all_words` to allow any token to match.
   */
  q?: string;
  /**
   * Defaults to the project in the path. `subprojects` includes that project and its descendants. `all`, `my_projects`, and `bookmarks` replace this context with all visible projects, projects the current user belongs to, or the current user's bookmarked projects, respectively.
   */
  scope?: "all" | "my_projects" | "bookmarks" | "subprojects";
  /**
   * Require all words to match. Default is `true` (all words must match).
   * Set to empty string to disable (any word matches). Any non-empty value enables this option.
   */
  all_words?: string;
  /**
   * Search titles only. Default is `false`.
   * Any non-empty value enables this option.
   */
  titles_only?: string;
  /**
   * Include issues in search results. Any non-empty value enables this search type.
   * If no search type parameters are specified, all types are searched.
   */
  issues?: 1;
  /**
   * Include news in search results. Any non-empty value enables this search type.
   * If no search type parameters are specified, all types are searched.
   */
  news?: 1;
  /**
   * Include wiki pages in search results. Any non-empty value enables this search type.
   * If no search type parameters are specified, all types are searched.
   */
  wiki_pages?: 1;
  /**
   * Include documents in search results. Any non-empty value enables this search type.
   * If no search type parameters are specified, all types are searched.
   */
  documents?: 1;
  /**
   * Include changesets in search results. Any non-empty value enables this search type.
   * If no search type parameters are specified, all types are searched.
   */
  changesets?: 1;
  /**
   * Include forum messages in search results. Any non-empty value enables this search type.
   * If no search type parameters are specified, all types are searched.
   */
  messages?: 1;
  /**
   * Only return open issues. Default is `false`.
   * Any non-empty value enables this option.
   */
  open_issues?: string;
  /**
   * Search attachment metadata (filenames and descriptions) associated with searchable records; file contents are not searched. `0` (default) searches record fields only, `1` searches record fields and attachment metadata, and `only` searches attachment metadata only. If `titles_only` is enabled, attachment metadata is searched only when this parameter is `only`.
   */
  attachments?: "0" | "1" | "only";
  /**
   * Include matching projects when the effective scope covers multiple projects or is global. Any non-empty value enables project results.
   */
  projects?: 1;
}

export interface GetFilesInput extends ListInput<never> {
  project_id: number | string;
}

export interface CreateFileInput {
  project_id: number | string;
  token: string;
  version_id?: number;
  filename?: string;
  description?: string;
  content_type?: string;
}

export type GetMyAccountInput = Record<string, never>;

export interface UpdateMyAccountInput {
  /**
   * Administrator-only. Ignored for non-administrator users.
   */
  login?: string;
  /**
   * Administrator-only. Ignored for non-administrator users.
   */
  admin?: boolean;
  firstname?: string;
  lastname?: string;
  mail?: string;
  language?: string;
  /**
   * Administrator-only. Ignored for non-administrator users.
   */
  auth_source_id?: number | null;
  /**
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
  notified_project_ids?: Array<number>;
  /**
   * Administrator-only. Ignored for non-administrator users.
   */
  must_change_passwd?: boolean;
  /**
   * Administrator-only. Ignored for non-administrator users.
   */
  generate_password?: boolean;
  /**
   * Administrator-only. Ignored for non-administrator users.
   */
  status?: number;
  custom_fields?: CustomFields;
  custom_field_values?: CustomFieldValues;
  /**
   * Administrator-only. Ignored for non-administrator users.
   */
  group_ids?: Array<number>;
  pref?: Pref;
}

export interface UpdateJournalInput {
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

export interface AddRelatedIssueInput {
  project_id: number | string;
  repository_id: number | string;
  revision: string;
  issue_id: number;
}

export interface RemoveRelatedIssueInput {
  project_id: number | string;
  repository_id: number | string;
  revision: string;
  issue_id: number;
}

export type GetWikiStartPageInclude = "attachments";

export interface GetWikiStartPageInput<
  I extends GetWikiStartPageInclude = GetWikiStartPageInclude,
> {
  project_id: number | string;
  /**
   * List of associated data to include in the response.
   * Values: `attachments` (file attachments)
   */
  include?: ReadonlyArray<I>;
  /**
   * Historical version of the start page. Supply `version` again when following a redirect to read that version.
   */
  version?: number;
}

export interface AddWatchersInput {
  user_id?: number;
  user_ids?: Array<number>;
  /**
   * Watchable resource type. For `wiki_page` and `message`, obtain resource IDs from search results.
   */
  object_type: "issue" | "wiki_page" | "message";
  object_id: number | Array<number>;
}

export interface RemoveWatcherFromResourcesInput {
  /**
   * Watchable resource type. For `wiki_page` and `message`, obtain resource IDs from search results.
   */
  object_type: "issue" | "wiki_page" | "message";
  /**
   * Resource IDs from which to remove the watcher.
   */
  object_id: ReadonlyArray<number>;
  /**
   * ID of the user or regular group to remove as a watcher.
   */
  user_id: number;
}

export interface DeleteTimeEntriesInput {
  /**
   * IDs of the records to delete.
   */
  ids: ReadonlyArray<number>;
}
