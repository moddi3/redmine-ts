// Generated from spec/redmine-openapi/*.yaml by `vp run gen`. Do not edit.

/**
 * Relation filter expression.
 * For `=` (default) and `!`, provide comma-separated issue IDs; pipes do not form an equality list.
 * Use `=pPROJECT_ID` for a relation to an issue in that project, `=!pPROJECT_ID` for a relation to an issue outside that project, or `!pPROJECT_ID` for no relation to an issue in that project.
 * Use `*o` for a relation to an open issue, `!o` for no relation to an open issue, `*` for any relation, or `!*` for none.
 */
export type RelationFilter = string;

export interface IdName {
  id: number;
  name: string;
}

export interface IssueStatusSummary {
  id: number;
  name: string;
  is_closed: boolean;
}

export type CustomFieldResponseValueType = string | null | Array<string>;

export interface CustomFieldValue {
  id: number;
  name: string;
  multiple?: boolean;
  value: CustomFieldResponseValueType;
}

export interface Attachment {
  id: number;
  filename: string;
  filesize: number;
  content_type: string | null;
  description: string | null;
  content_url: string;
  thumbnail_url?: string;
  author: IdName;
  created_on: string;
}

export interface IssueRelation {
  id: number;
  issue_id: number;
  issue_to_id: number;
  relation_type:
    | "relates"
    | "duplicates"
    | "duplicated"
    | "blocks"
    | "blocked"
    | "precedes"
    | "follows"
    | "copied_to"
    | "copied_from";
  delay: number | null;
}

export interface IssueSummary {
  id: number;
  project: IdName;
  tracker: IdName;
  status: IssueStatusSummary;
  priority: IdName;
  author: IdName;
  assigned_to?: IdName;
  category?: IdName;
  fixed_version?: IdName;
  parent?: {
    id: number;
  };
  subject: string;
  description: string | null;
  start_date: string | null;
  due_date: string | null;
  done_ratio: number;
  is_private: boolean;
  estimated_hours: number | null;
  total_estimated_hours: number | null;
  /**
   * Returned when the current user can view spent time in the project.
   */
  spent_hours?: number;
  /**
   * Returned when the current user can view spent time in the project.
   */
  total_spent_hours?: number;
  /**
   * Visible custom-field values. Omitted when no custom fields are visible.
   */
  custom_fields?: Array<CustomFieldValue>;
  created_on: string;
  updated_on: string;
  closed_on: string | null;
  attachments?: Array<Attachment>;
  /**
   * Included with `include=relations`.
   */
  relations?: Array<IssueRelation>;
}

export type CustomFieldRequestValueType =
  | string
  | null
  | Array<string>
  | {
      token: string;
    };

export type CustomFields = Array<{
  id: number;
  value?: CustomFieldRequestValueType;
}>;

export type CustomFieldValues = Record<string, CustomFieldRequestValueType>;

/**
 * Attach files using the tokens returned by the upload endpoint. List each token once per request.
 * Redmine can save the record and skip attachments that fail metadata validation. Read the record with `include=attachments` to check which files were attached. If Redmine skips a file for invalid metadata, correct the metadata and retry with the same token.
 *
 * To display an attached image inline, reference its filename using the server's [configured text format](https://www.redmine.org/projects/redmine/wiki/RedmineTextFormatting).
 */
export type Uploads = Array<{
  /**
   * Redmine skips the attachment entry if the token is missing or blank.
   */
  token?: string;
  filename?: string;
  /**
   * Redmine skips the attachment if its description exceeds 255 characters after trimming.
   */
  description?: string;
  content_type?: string;
}>;

export interface IssueChild {
  id: number;
  tracker: IdName;
  subject: string;
  children?: Array<IssueChild>;
}

export interface Issue {
  id: number;
  project: IdName;
  tracker: IdName;
  status: IssueStatusSummary;
  priority: IdName;
  author: IdName;
  assigned_to?: IdName;
  category?: IdName;
  fixed_version?: IdName;
  parent?: {
    id: number;
  };
  subject: string;
  description: string | null;
  start_date: string | null;
  due_date: string | null;
  done_ratio: number;
  is_private: boolean;
  estimated_hours: number | null;
  total_estimated_hours: number | null;
  /**
   * Returned when the current user can view spent time in the project.
   */
  spent_hours?: number;
  /**
   * Returned when the current user can view spent time in the project.
   */
  total_spent_hours?: number;
  /**
   * Visible custom-field values. Omitted when no custom fields are visible.
   */
  custom_fields?: Array<CustomFieldValue>;
  created_on: string;
  updated_on: string;
  closed_on: string | null;
  /**
   * Redmine orders changesets by commit time, oldest first by default. This client keeps that order whatever the current user's `comments_sorting` preference; with `normalize: false`, a `desc` preference reverses it.
   */
  changesets?: Array<{
    revision: string;
    user?: IdName;
    comments: string;
    committed_on: string;
  }>;
  /**
   * Included with `include=children` when descendants exist. Contains only visible descendants. The array may be empty when all descendants are hidden.
   */
  children?: Array<IssueChild>;
  attachments?: Array<Attachment>;
  /**
   * Included with `include=relations` when at least one relation to a visible issue exists.
   */
  relations?: Array<IssueRelation>;
  /**
   * Included with `include=journals`. When an update changes issue fields and adds a private note, Redmine records the changes and the note in separate journals.
   * Private journals are visible to their author and users with the View private notes permission. Redmine omits journals with no notes and no changes visible to the current user.
   * Ordered by creation time, oldest first by default. This client keeps that order whatever the current user's `comments_sorting` preference; with `normalize: false`, a `desc` preference reverses it.
   */
  journals?: Array<{
    /**
     * Use this ID when updating a journal. The `#note-N` anchor number on the issue page can differ from the journal's position in this array.
     */
    id: number;
    user: IdName;
    notes: string | null;
    created_on: string;
    updated_on: string;
    updated_by?: IdName;
    private_notes: boolean;
    /**
     * For attachment changes, `property` is `attachment` and `name` is the attachment ID as a string.
     * The filename appears in `new_value` for additions and in `old_value` for removals.
     *
     * On the parent issue, a subtask change has `property` set to `attr` and `name` set to `child_id`.
     * The subtask ID appears as a string in `new_value` for additions and in `old_value` for removals.
     */
    details: Array<{
      property: string;
      name: string;
      old_value: string | null;
      new_value: string | null;
    }>;
  }>;
  /**
   * Users and regular groups watching the issue. Included with `include=watchers` when the current user can view issue watchers.
   */
  watchers?: Array<IdName>;
  allowed_statuses?: Array<IssueStatusSummary>;
}

export interface AddWatcher {
  /**
   * User or regular group ID. Ignored when `watcher` is present.
   */
  user_id?: number;
  /**
   * Provide `user_id` for one user or regular group, or `user_ids` for several.
   */
  watcher?: {
    user_id?: number;
    user_ids?: Array<number>;
  };
}

export interface ProjectSummary {
  id: number;
  name: string;
  identifier: string;
  description: string | null;
  homepage: string | null;
  parent?: IdName;
  status: number;
  is_public: boolean;
  inherit_members: boolean;
  /**
   * Visible custom-field values. Omitted when no custom fields are visible.
   */
  custom_fields?: Array<CustomFieldValue>;
  trackers?: Array<IdName>;
  /**
   * Included when requested and the current user can view issues.
   */
  issue_categories?: Array<IdName>;
  /**
   * Included when requested and the current user can view time entries.
   */
  time_entry_activities?: Array<IdName>;
  enabled_modules?: Array<IdName>;
  issue_custom_fields?: Array<IdName>;
  created_on: string;
  updated_on: string;
}

export interface Project {
  id: number;
  name: string;
  identifier: string;
  description: string | null;
  homepage: string | null;
  parent?: IdName;
  status: number;
  is_public: boolean;
  inherit_members: boolean;
  default_version?: IdName;
  default_assignee?: IdName;
  /**
   * Visible custom-field values. Omitted when no custom fields are visible.
   */
  custom_fields?: Array<CustomFieldValue>;
  trackers?: Array<IdName>;
  /**
   * Included when requested and the current user can view issues.
   */
  issue_categories?: Array<IdName>;
  /**
   * Included when requested and the current user can view time entries.
   */
  time_entry_activities?: Array<IdName>;
  enabled_modules?: Array<IdName>;
  issue_custom_fields?: Array<IdName>;
  created_on: string;
  updated_on: string;
}

/**
 * @stability alpha
 */
export interface MembershipRole {
  id: number;
  name: string;
  inherited?: boolean;
}

/**
 * @stability alpha
 */
export interface Membership {
  id: number;
  project: IdName;
  user?: IdName;
  group?: IdName;
  roles: Array<MembershipRole>;
  /**
   * Anonymous users, represented by the built-in Anonymous group.
   */
  group_anonymous?: IdName;
  /**
   * Logged-in users who are not project members, represented by the built-in Non member group.
   */
  group_non_member?: IdName;
}

/**
 * Provide `user_id` for one user or group, or `user_ids` for several. If both fields are supplied, Redmine uses `user_id`.
 * Redmine rolls back the batch if any membership fails validation.
 * @stability alpha
 */
export interface CreateMembership {
  user_id?: number;
  role_ids: Array<number>;
  user_ids?: Array<number>;
}

export interface UserSummary {
  id: number;
  login: string;
  admin: boolean;
  firstname: string;
  lastname: string;
  mail: string;
  created_on: string;
  updated_on: string;
  last_login_on: string | null;
  passwd_changed_on: string | null;
  /**
   * Returned when Gravatar icons are enabled.
   */
  avatar_url?: string;
  twofa_scheme: string | null;
  status: number;
  /**
   * Included when requested and this user has an external authentication source.
   */
  auth_source?: IdName;
  /**
   * Visible custom-field values. Omitted when no custom fields are visible.
   */
  custom_fields?: Array<CustomFieldValue>;
}

export interface Pref {
  hide_mail?: boolean;
  time_zone?: string | null;
  comments_sorting?: "asc" | "desc";
  /**
   * Show a warning when leaving unsaved changes. Only the string `0` disables the warning; the string `1` enables it.
   */
  warn_on_leaving_unsaved?: "0" | "1";
  no_self_notified?: boolean;
  notify_about_high_priority_issues?: boolean;
  /**
   * Set to `null` to use the default textarea font.
   */
  textarea_font?: "monospace" | "proportional" | null;
  recently_used_projects?: number;
  history_default_tab?:
    | "notes"
    | "history"
    | "properties"
    | "time_entries"
    | "changesets"
    | "last_tab_visited";
  toolbar_language_options?: string;
  default_issue_query?: number | null;
  default_project_query?: number | null;
  /**
   * `issue_assigned_to_me` needs Redmine 7.0 or newer.
   */
  auto_watch_on?: Array<"issue_created" | "issue_contributed_to" | "issue_assigned_to_me">;
}

export interface User {
  id: number;
  login: string;
  /**
   * Returned when the current user is an administrator or is viewing their own record.
   */
  admin?: boolean;
  firstname: string;
  lastname: string;
  /**
   * Returned when the current user is an administrator or the user represented by this record has not hidden their email address.
   */
  mail?: string;
  created_on: string;
  updated_on: string;
  last_login_on: string | null;
  passwd_changed_on: string | null;
  /**
   * Returned when Gravatar icons are enabled.
   */
  avatar_url?: string;
  /**
   * Returned when the current user is an administrator or is viewing their own record.
   */
  twofa_scheme?: string | null;
  /**
   * Returned when the current user is an administrator, or is viewing their own record without OAuth authentication.
   */
  api_key?: string;
  /**
   * Returned to administrators.
   */
  status?: number;
  /**
   * Visible custom-field values. Omitted when no custom fields are visible.
   */
  custom_fields?: Array<CustomFieldValue>;
  /**
   * Included for administrators when requested and this user has an external authentication source.
   */
  auth_source?: IdName;
  /**
   * Included for administrators when requested.
   */
  groups?: Array<IdName>;
  /**
   * Project memberships visible to the current user. Memberships in archived projects are excluded.
   */
  memberships?: Array<{
    id: number;
    project: IdName;
    roles: Array<{
      id: number;
      name: string;
      inherited?: boolean;
    }>;
  }>;
}

export interface TimeEntry {
  id: number;
  project: IdName;
  issue?: {
    id: number;
  };
  user: IdName;
  activity: IdName;
  hours: number;
  comments: string | null;
  spent_on: string;
  created_on: string;
  updated_on: string;
  /**
   * Visible custom-field values. Omitted when no custom fields are visible.
   */
  custom_fields?: Array<CustomFieldValue>;
}

export interface NewsSummary {
  id: number;
  project: IdName;
  author: IdName;
  title: string;
  summary: string | null;
  description: string;
  created_on: string;
}

export interface NewsComment {
  id: number;
  author: IdName;
  content: string;
}

export interface News {
  id: number;
  project: IdName;
  author: IdName;
  title: string;
  summary?: string;
  description: string;
  created_on: string;
  attachments?: Array<Attachment>;
  /**
   * Redmine orders comments by creation time, oldest first by default. This client keeps that order whatever the current user's `comments_sorting` preference; with `normalize: false`, a `desc` preference reverses it.
   */
  comments?: Array<NewsComment>;
}

/**
 * @stability alpha
 */
export interface VersionSummary {
  id: number;
  project: IdName;
  name: string;
  description: string | null;
  status: "open" | "locked" | "closed";
  due_date: string | null;
  sharing: "none" | "descendants" | "hierarchy" | "tree" | "system";
  wiki_page_title: string | null;
  /**
   * Visible custom-field values. Omitted when no custom fields are visible.
   */
  custom_fields?: Array<CustomFieldValue>;
  created_on: string;
  updated_on: string;
}

/**
 * @stability alpha
 */
export interface Version {
  id: number;
  project: IdName;
  name: string;
  description: string | null;
  status: "open" | "locked" | "closed";
  due_date: string | null;
  sharing: "none" | "descendants" | "hierarchy" | "tree" | "system";
  wiki_page_title: string | null;
  /**
   * Returned when the current user can view spent time in the version's project.
   */
  estimated_hours?: number;
  /**
   * Returned when the current user can view spent time in the version's project.
   */
  spent_hours?: number;
  /**
   * Visible custom-field values. Omitted when no custom fields are visible.
   */
  custom_fields?: Array<CustomFieldValue>;
  created_on: string;
  updated_on: string;
}

/**
 * @stability alpha
 */
export interface WikiPageSummary {
  title: string;
  parent?: {
    title: string;
  };
  version: number;
  /**
   * @since 7.0
   */
  project?: IdName;
  created_on: string;
  updated_on: string;
}

/**
 * @stability alpha
 */
export interface WikiPage {
  title: string;
  parent?: {
    title: string;
  };
  text: string;
  version: number;
  author: IdName;
  comments: string | null;
  /**
   * @since 7.0
   */
  project?: IdName;
  created_on: string;
  updated_on: string;
  attachments?: Array<Attachment>;
}

/**
 * @stability alpha
 */
export interface Query {
  id: number;
  name: string;
  is_public: boolean;
  project_id: number | null;
}

/**
 * @stability alpha
 */
export interface IssueStatus {
  id: number;
  name: string;
  is_closed: boolean;
  description: string | null;
}

/**
 * @stability alpha
 */
export interface Tracker {
  id: number;
  name: string;
  default_status: IdName;
  description: string | null;
  enabled_standard_fields: Array<string>;
}

/**
 * @stability alpha
 */
export interface IssueCategory {
  id: number;
  project: IdName;
  name: string;
  assigned_to?: IdName;
}

/**
 * @stability alpha
 */
export interface IssuePriority {
  id: number;
  name: string;
  is_default: boolean;
  active: boolean;
  /**
   * Visible custom-field values. Omitted when no custom fields are visible.
   */
  custom_fields?: Array<CustomFieldValue>;
}

/**
 * @stability alpha
 */
export interface TimeEntryActivity {
  id: number;
  name: string;
  is_default: boolean;
  active: boolean;
  /**
   * Visible custom-field values. Omitted when no custom fields are visible.
   */
  custom_fields?: Array<CustomFieldValue>;
}

/**
 * @stability alpha
 */
export interface DocumentCategory {
  id: number;
  name: string;
  is_default: boolean;
  active: boolean;
  /**
   * Visible custom-field values. Omitted when no custom fields are visible.
   */
  custom_fields?: Array<CustomFieldValue>;
}

/**
 * @stability alpha
 */
export interface Role {
  id: number;
  name: string;
  assignable: boolean;
  issues_visibility: string;
  time_entries_visibility: string;
  users_visibility: string;
  permissions: Array<string>;
}

/**
 * @stability alpha
 */
export interface GroupSummary {
  id: number;
  name: string;
  builtin?: string;
  /**
   * Visible custom-field values. Omitted when no custom fields are visible.
   */
  custom_fields?: Array<CustomFieldValue>;
}

/**
 * @stability alpha
 */
export interface Group {
  id: number;
  name: string;
  builtin?: string;
  /**
   * Visible custom-field values. Omitted when no custom fields are visible.
   */
  custom_fields?: Array<CustomFieldValue>;
  /**
   * Included when requested, except for the built-in Anonymous and Non member groups.
   */
  users?: Array<IdName>;
  /**
   * Project memberships visible to the current user. Memberships in archived projects are excluded.
   */
  memberships?: Array<{
    id: number;
    project: IdName;
    roles: Array<MembershipRole>;
  }>;
}

/**
 * @stability alpha
 */
export interface CustomField {
  id: number;
  name: string;
  description: string | null;
  customized_type:
    | "issue"
    | "time_entry"
    | "project"
    | "version"
    | "document"
    | "user"
    | "group"
    | "time_entry_activity"
    | "issue_priority"
    | "document_category";
  field_format:
    | "enumeration"
    | "string"
    | "version"
    | "attachment"
    | "user"
    | "list"
    | "link"
    | "float"
    | "int"
    | "date"
    | "bool"
    | "text"
    | "progressbar";
  regexp: string;
  min_length: number | null;
  max_length: number | null;
  is_required: boolean;
  /**
   * @since 7.0
   */
  is_for_all?: boolean;
  is_filter: boolean;
  searchable: boolean;
  multiple: boolean;
  default_value: string | null;
  /**
   * Only returned for date custom fields. When date_offset, default_value holds the offset in days from the current date.
   * @since 7.0
   */
  default_value_mode?: "fixed_date" | "date_offset";
  visible: boolean;
  editable: boolean;
  /**
   * Returned for issue custom fields.
   * @since 7.0
   */
  projects?: Array<IdName>;
  /**
   * Returned for issue custom fields.
   */
  trackers?: Array<IdName>;
  /**
   * Returned for issue, time-entry, project and version custom fields.
   */
  roles?: Array<IdName>;
  /**
   * Returned when the field format exposes a nonempty list of possible values.
   */
  possible_values?: Array<{
    value: string;
    label: string;
  }>;
}

/**
 * @stability alpha
 */
export interface Search {
  id: number;
  title: string;
  type: string;
  url: string;
  description: string | null;
  datetime: string;
}

/**
 * @stability alpha
 */
export interface File {
  id: number;
  filename: string;
  filesize: number;
  content_type: string | null;
  description: string | null;
  content_url: string;
  thumbnail_url?: string;
  author: IdName;
  created_on: string;
  version?: IdName;
  digest: string;
  downloads: number;
}

/**
 * @stability alpha
 */
export interface MyAccount {
  id: number;
  login: string;
  admin: boolean;
  firstname: string;
  lastname: string;
  mail: string;
  created_on: string;
  last_login_on: string | null;
  /**
   * Not returned when the request is authenticated via OAuth.
   */
  api_key?: string;
  custom_fields?: Array<CustomFieldValue>;
}
