// Generated from spec/redmine-openapi/*.yaml by `vp run gen`. Do not edit.

import type { CatalogEntry, JsonSchema } from "../core/catalog.ts";

const DRAFT = "https://json-schema.org/draft/2020-12/schema";

const scalar: JsonSchema = { type: ["string", "number"] };

const scalars: JsonSchema = { type: "array", items: scalar, minItems: 1 };

const many: JsonSchema = { anyOf: [scalar, scalars] };

const pair: JsonSchema = { type: "array", prefixItems: [scalar, scalar], minItems: 2, maxItems: 2 };

const text: JsonSchema = { type: "string" };

const yes: JsonSchema = { const: true };

const opRaw: JsonSchema = {
  type: "object",
  properties: { raw: text },
  required: ["raw"],
  additionalProperties: false,
};

const opNot: JsonSchema = {
  type: "object",
  properties: { not: many },
  required: ["not"],
  additionalProperties: false,
};

const opGte: JsonSchema = {
  type: "object",
  properties: { gte: scalar },
  required: ["gte"],
  additionalProperties: false,
};

const opLte: JsonSchema = {
  type: "object",
  properties: { lte: scalar },
  required: ["lte"],
  additionalProperties: false,
};

const opBetween: JsonSchema = {
  type: "object",
  properties: { between: pair },
  required: ["between"],
  additionalProperties: false,
};

const opContains: JsonSchema = {
  type: "object",
  properties: { contains: text },
  required: ["contains"],
  additionalProperties: false,
};

const opNotContains: JsonSchema = {
  type: "object",
  properties: { not_contains: text },
  required: ["not_contains"],
  additionalProperties: false,
};

const opStartsWith: JsonSchema = {
  type: "object",
  properties: { starts_with: text },
  required: ["starts_with"],
  additionalProperties: false,
};

const opEndsWith: JsonSchema = {
  type: "object",
  properties: { ends_with: text },
  required: ["ends_with"],
  additionalProperties: false,
};

const opAny: JsonSchema = {
  type: "object",
  properties: { any: yes },
  required: ["any"],
  additionalProperties: false,
};

const opNone: JsonSchema = {
  type: "object",
  properties: { none: yes },
  required: ["none"],
  additionalProperties: false,
};

const opContainsId: JsonSchema = {
  type: "object",
  properties: { contains: scalar },
  required: ["contains"],
  additionalProperties: false,
};

const outIdName: JsonSchema = {
  type: "object",
  properties: { id: { type: "integer" }, name: { type: "string" } },
  required: ["id", "name"],
};

const outIssueStatusSummary: JsonSchema = {
  type: "object",
  properties: { id: { type: "integer" }, name: { type: "string" }, is_closed: { type: "boolean" } },
  required: ["id", "name", "is_closed"],
};

const outCustomFieldResponseValueType: JsonSchema = {
  anyOf: [{ type: ["string", "null"] }, { type: "array", items: { type: "string" } }],
};

const outCustomFieldValue: JsonSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    name: { type: "string" },
    multiple: { type: "boolean" },
    value: outCustomFieldResponseValueType,
  },
  required: ["id", "name", "value"],
};

const outAttachment: JsonSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    filename: { type: "string" },
    filesize: { type: "integer" },
    content_type: { type: ["string", "null"] },
    description: { type: ["string", "null"] },
    content_url: { type: "string" },
    thumbnail_url: { type: "string" },
    author: outIdName,
    created_on: { type: "string", format: "date-time" },
  },
  required: [
    "id",
    "filename",
    "filesize",
    "content_type",
    "description",
    "content_url",
    "author",
    "created_on",
  ],
};

const outIssueRelation: JsonSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    issue_id: { type: "integer" },
    issue_to_id: { type: "integer" },
    relation_type: {
      type: "string",
      enum: [
        "relates",
        "duplicates",
        "duplicated",
        "blocks",
        "blocked",
        "precedes",
        "follows",
        "copied_to",
        "copied_from",
      ],
    },
    delay: { type: ["integer", "null"] },
  },
  required: ["id", "issue_id", "issue_to_id", "relation_type", "delay"],
};

const outIssueSummary: JsonSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    project: outIdName,
    tracker: outIdName,
    status: outIssueStatusSummary,
    priority: outIdName,
    author: outIdName,
    assigned_to: outIdName,
    category: outIdName,
    fixed_version: outIdName,
    parent: { type: "object", properties: { id: { type: "integer" } }, required: ["id"] },
    subject: { type: "string" },
    description: { type: ["string", "null"] },
    start_date: { type: ["string", "null"], format: "date" },
    due_date: { type: ["string", "null"], format: "date" },
    done_ratio: { type: "integer", minimum: 0, maximum: 100 },
    is_private: { type: "boolean" },
    estimated_hours: { type: ["number", "null"] },
    total_estimated_hours: { type: ["number", "null"] },
    spent_hours: {
      description: "Returned when the current user can view spent time in the project.",
      type: "number",
    },
    total_spent_hours: {
      description: "Returned when the current user can view spent time in the project.",
      type: "number",
    },
    custom_fields: {
      description: "Visible custom-field values. Omitted when no custom fields are visible.",
      type: "array",
      items: outCustomFieldValue,
    },
    created_on: { type: "string", format: "date-time" },
    updated_on: { type: "string", format: "date-time" },
    closed_on: { type: ["string", "null"], format: "date-time" },
    attachments: { type: "array", items: outAttachment },
    relations: {
      description: "Included with `include=relations`.",
      type: "array",
      items: outIssueRelation,
    },
  },
  required: [
    "id",
    "project",
    "tracker",
    "status",
    "priority",
    "author",
    "subject",
    "description",
    "start_date",
    "due_date",
    "done_ratio",
    "is_private",
    "estimated_hours",
    "total_estimated_hours",
    "created_on",
    "updated_on",
    "closed_on",
  ],
};

const inCustomFieldRequestValueType: JsonSchema = {
  anyOf: [
    { type: ["string", "null"] },
    { type: "array", items: { type: "string" } },
    {
      description:
        "Use an upload token to set an attachment-format custom field. Redmine returns a validation error for an invalid token.",
      type: "object",
      properties: { token: { type: "string" } },
      required: ["token"],
      additionalProperties: false,
    },
  ],
};

const inCustomFields: JsonSchema = {
  type: "array",
  items: {
    type: "object",
    properties: { id: { type: "integer" }, value: inCustomFieldRequestValueType },
    required: ["id"],
    additionalProperties: false,
  },
};

const inCustomFieldValues: JsonSchema = {
  type: "object",
  additionalProperties: inCustomFieldRequestValueType,
};

const inUploads: JsonSchema = {
  description:
    "Attach files using the tokens returned by the upload endpoint. List each token once per request.\nRedmine can save the record and skip attachments that fail metadata validation. Read the record with `include=attachments` to check which files were attached. If Redmine skips a file for invalid metadata, correct the metadata and retry with the same token.\n\nTo display an attached image inline, reference its filename using the server's [configured text format](https://www.redmine.org/projects/redmine/wiki/RedmineTextFormatting).",
  type: "array",
  items: {
    type: "object",
    properties: {
      token: {
        description: "Redmine skips the attachment entry if the token is missing or blank.",
        type: "string",
      },
      filename: { type: "string" },
      description: {
        description:
          "Redmine skips the attachment if its description exceeds 255 characters after trimming.",
        type: "string",
      },
      content_type: { type: "string" },
    },
    additionalProperties: false,
  },
};

const outIssueChild: JsonSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    tracker: outIdName,
    subject: { type: "string" },
    children: {
      type: "array",
      items: { type: "object", description: "Same shape as the enclosing issue_child." },
    },
  },
  required: ["id", "tracker", "subject"],
};

const outIssue: JsonSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    project: outIdName,
    tracker: outIdName,
    status: outIssueStatusSummary,
    priority: outIdName,
    author: outIdName,
    assigned_to: outIdName,
    category: outIdName,
    fixed_version: outIdName,
    parent: { type: "object", properties: { id: { type: "integer" } }, required: ["id"] },
    subject: { type: "string" },
    description: { type: ["string", "null"] },
    start_date: { type: ["string", "null"], format: "date" },
    due_date: { type: ["string", "null"], format: "date" },
    done_ratio: { type: "integer", minimum: 0, maximum: 100 },
    is_private: { type: "boolean" },
    estimated_hours: { type: ["number", "null"] },
    total_estimated_hours: { type: ["number", "null"] },
    spent_hours: {
      description: "Returned when the current user can view spent time in the project.",
      type: "number",
    },
    total_spent_hours: {
      description: "Returned when the current user can view spent time in the project.",
      type: "number",
    },
    custom_fields: {
      description: "Visible custom-field values. Omitted when no custom fields are visible.",
      type: "array",
      items: outCustomFieldValue,
    },
    created_on: { type: "string", format: "date-time" },
    updated_on: { type: "string", format: "date-time" },
    closed_on: { type: ["string", "null"], format: "date-time" },
    changesets: {
      description:
        "Redmine orders changesets by commit time, oldest first by default. This client keeps that order whatever the current user's `comments_sorting` preference; with `normalize: false`, a `desc` preference reverses it.",
      type: "array",
      items: {
        type: "object",
        properties: {
          revision: { type: "string" },
          user: outIdName,
          comments: { type: "string" },
          committed_on: { type: "string", format: "date-time" },
        },
        required: ["revision", "comments", "committed_on"],
      },
    },
    children: {
      description:
        "Included with `include=children` when descendants exist. Contains only visible descendants. The array may be empty when all descendants are hidden.",
      type: "array",
      items: outIssueChild,
    },
    attachments: { type: "array", items: outAttachment },
    relations: {
      description:
        "Included with `include=relations` when at least one relation to a visible issue exists.",
      type: "array",
      items: outIssueRelation,
    },
    journals: {
      description:
        "Included with `include=journals`. When an update changes issue fields and adds a private note, Redmine records the changes and the note in separate journals.\nPrivate journals are visible to their author and users with the View private notes permission. Redmine omits journals with no notes and no changes visible to the current user.\nOrdered by creation time, oldest first by default. This client keeps that order whatever the current user's `comments_sorting` preference; with `normalize: false`, a `desc` preference reverses it.",
      type: "array",
      items: {
        type: "object",
        properties: {
          id: {
            description:
              "Use this ID when updating a journal. The `#note-N` anchor number on the issue page can differ from the journal's position in this array.",
            type: "integer",
          },
          user: outIdName,
          notes: { type: ["string", "null"] },
          created_on: { type: "string", format: "date-time" },
          updated_on: { type: "string", format: "date-time" },
          updated_by: outIdName,
          private_notes: { type: "boolean" },
          details: {
            description:
              "For attachment changes, `property` is `attachment` and `name` is the attachment ID as a string.\nThe filename appears in `new_value` for additions and in `old_value` for removals.\n\nOn the parent issue, a subtask change has `property` set to `attr` and `name` set to `child_id`.\nThe subtask ID appears as a string in `new_value` for additions and in `old_value` for removals.",
            type: "array",
            items: {
              type: "object",
              properties: {
                property: { type: "string" },
                name: { type: "string" },
                old_value: { type: ["string", "null"] },
                new_value: { type: ["string", "null"] },
              },
              required: ["property", "name", "old_value", "new_value"],
            },
          },
        },
        required: ["id", "user", "notes", "created_on", "updated_on", "private_notes", "details"],
      },
    },
    watchers: {
      description:
        "Users and regular groups watching the issue. Included with `include=watchers` when the current user can view issue watchers.",
      type: "array",
      items: outIdName,
    },
    allowed_statuses: { type: "array", items: outIssueStatusSummary },
  },
  required: [
    "id",
    "project",
    "tracker",
    "status",
    "priority",
    "author",
    "subject",
    "description",
    "start_date",
    "due_date",
    "done_ratio",
    "is_private",
    "estimated_hours",
    "total_estimated_hours",
    "created_on",
    "updated_on",
    "closed_on",
  ],
};

const outProjectSummary: JsonSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    name: { type: "string" },
    identifier: { type: "string" },
    description: { type: ["string", "null"] },
    homepage: { type: ["string", "null"] },
    parent: outIdName,
    status: { type: "integer" },
    is_public: { type: "boolean" },
    inherit_members: { type: "boolean" },
    custom_fields: {
      description: "Visible custom-field values. Omitted when no custom fields are visible.",
      type: "array",
      items: outCustomFieldValue,
    },
    trackers: { type: "array", items: outIdName },
    issue_categories: {
      description: "Included when requested and the current user can view issues.",
      type: "array",
      items: outIdName,
    },
    time_entry_activities: {
      description: "Included when requested and the current user can view time entries.",
      type: "array",
      items: outIdName,
    },
    enabled_modules: { type: "array", items: outIdName },
    issue_custom_fields: { type: "array", items: outIdName },
    created_on: { type: "string", format: "date-time" },
    updated_on: { type: "string", format: "date-time" },
  },
  required: [
    "id",
    "name",
    "identifier",
    "description",
    "homepage",
    "status",
    "is_public",
    "inherit_members",
    "created_on",
    "updated_on",
  ],
};

const outProject: JsonSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    name: { type: "string" },
    identifier: { type: "string" },
    description: { type: ["string", "null"] },
    homepage: { type: ["string", "null"] },
    parent: outIdName,
    status: { type: "integer" },
    is_public: { type: "boolean" },
    inherit_members: { type: "boolean" },
    default_version: outIdName,
    default_assignee: outIdName,
    custom_fields: {
      description: "Visible custom-field values. Omitted when no custom fields are visible.",
      type: "array",
      items: outCustomFieldValue,
    },
    trackers: { type: "array", items: outIdName },
    issue_categories: {
      description: "Included when requested and the current user can view issues.",
      type: "array",
      items: outIdName,
    },
    time_entry_activities: {
      description: "Included when requested and the current user can view time entries.",
      type: "array",
      items: outIdName,
    },
    enabled_modules: { type: "array", items: outIdName },
    issue_custom_fields: { type: "array", items: outIdName },
    created_on: { type: "string", format: "date-time" },
    updated_on: { type: "string", format: "date-time" },
  },
  required: [
    "id",
    "name",
    "identifier",
    "description",
    "homepage",
    "status",
    "is_public",
    "inherit_members",
    "created_on",
    "updated_on",
  ],
};

const outMembershipRole: JsonSchema = {
  type: "object",
  properties: { id: { type: "integer" }, name: { type: "string" }, inherited: { type: "boolean" } },
  required: ["id", "name"],
};

const outMembership: JsonSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    project: outIdName,
    user: outIdName,
    group: outIdName,
    roles: { type: "array", items: outMembershipRole },
    group_anonymous: outIdName,
    group_non_member: outIdName,
  },
  required: ["id", "project", "roles"],
};

const outUserSummary: JsonSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    login: { type: "string" },
    admin: { type: "boolean" },
    firstname: { type: "string" },
    lastname: { type: "string" },
    mail: { type: "string" },
    created_on: { type: "string", format: "date-time" },
    updated_on: { type: "string", format: "date-time" },
    last_login_on: { type: ["string", "null"], format: "date-time" },
    passwd_changed_on: { type: ["string", "null"], format: "date-time" },
    avatar_url: { description: "Returned when Gravatar icons are enabled.", type: "string" },
    twofa_scheme: { type: ["string", "null"] },
    status: { type: "integer" },
    auth_source: outIdName,
    custom_fields: {
      description: "Visible custom-field values. Omitted when no custom fields are visible.",
      type: "array",
      items: outCustomFieldValue,
    },
  },
  required: [
    "id",
    "login",
    "admin",
    "firstname",
    "lastname",
    "mail",
    "created_on",
    "updated_on",
    "last_login_on",
    "passwd_changed_on",
    "twofa_scheme",
    "status",
  ],
};

const inPref: JsonSchema = {
  type: "object",
  properties: {
    hide_mail: { type: "boolean" },
    time_zone: { type: ["string", "null"] },
    comments_sorting: { type: "string", enum: ["asc", "desc"] },
    warn_on_leaving_unsaved: {
      description:
        "Show a warning when leaving unsaved changes. Only the string `0` disables the warning; the string `1` enables it.",
      type: "string",
      enum: ["0", "1"],
    },
    no_self_notified: { type: "boolean" },
    notify_about_high_priority_issues: { type: "boolean" },
    textarea_font: {
      description: "Set to `null` to use the default textarea font.",
      type: ["string", "null"],
      enum: ["monospace", "proportional", null],
    },
    recently_used_projects: { type: "integer" },
    history_default_tab: {
      type: "string",
      enum: ["notes", "history", "properties", "time_entries", "changesets", "last_tab_visited"],
    },
    toolbar_language_options: { type: "string" },
    default_issue_query: { type: ["integer", "null"] },
    default_project_query: { type: ["integer", "null"] },
    auto_watch_on: {
      description: "`issue_assigned_to_me` needs Redmine 7.0 or newer.",
      type: "array",
      items: {
        type: "string",
        enum: ["issue_created", "issue_contributed_to", "issue_assigned_to_me"],
      },
    },
  },
  additionalProperties: false,
};

const outUser: JsonSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    login: { type: "string" },
    admin: {
      description:
        "Returned when the current user is an administrator or is viewing their own record.",
      type: "boolean",
    },
    firstname: { type: "string" },
    lastname: { type: "string" },
    mail: {
      description:
        "Returned when the current user is an administrator or the user represented by this record has not hidden their email address.",
      type: "string",
    },
    created_on: { type: "string", format: "date-time" },
    updated_on: { type: "string", format: "date-time" },
    last_login_on: { type: ["string", "null"], format: "date-time" },
    passwd_changed_on: { type: ["string", "null"], format: "date-time" },
    avatar_url: { description: "Returned when Gravatar icons are enabled.", type: "string" },
    twofa_scheme: {
      description:
        "Returned when the current user is an administrator or is viewing their own record.",
      type: ["string", "null"],
    },
    api_key: {
      description:
        "Returned when the current user is an administrator, or is viewing their own record without OAuth authentication.",
      type: "string",
    },
    status: { description: "Returned to administrators.", type: "integer" },
    custom_fields: {
      description: "Visible custom-field values. Omitted when no custom fields are visible.",
      type: "array",
      items: outCustomFieldValue,
    },
    auth_source: outIdName,
    groups: {
      description: "Included for administrators when requested.",
      type: "array",
      items: outIdName,
    },
    memberships: {
      description:
        "Project memberships visible to the current user. Memberships in archived projects are excluded.",
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "integer" },
          project: outIdName,
          roles: {
            type: "array",
            items: {
              type: "object",
              properties: {
                id: { type: "integer" },
                name: { type: "string" },
                inherited: { type: "boolean" },
              },
              required: ["id", "name"],
            },
          },
        },
        required: ["id", "project", "roles"],
      },
    },
  },
  required: [
    "id",
    "login",
    "firstname",
    "lastname",
    "created_on",
    "updated_on",
    "last_login_on",
    "passwd_changed_on",
  ],
};

const outTimeEntry: JsonSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    project: outIdName,
    issue: { type: "object", properties: { id: { type: "integer" } }, required: ["id"] },
    user: outIdName,
    activity: outIdName,
    hours: { type: "number" },
    comments: { type: ["string", "null"] },
    spent_on: { type: "string", format: "date" },
    created_on: { type: "string", format: "date-time" },
    updated_on: { type: "string", format: "date-time" },
    custom_fields: {
      description: "Visible custom-field values. Omitted when no custom fields are visible.",
      type: "array",
      items: outCustomFieldValue,
    },
  },
  required: [
    "id",
    "project",
    "user",
    "activity",
    "hours",
    "comments",
    "spent_on",
    "created_on",
    "updated_on",
  ],
};

const outNewsSummary: JsonSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    project: outIdName,
    author: outIdName,
    title: { type: "string" },
    summary: { type: ["string", "null"] },
    description: { type: "string" },
    created_on: { type: "string", format: "date-time" },
  },
  required: ["id", "project", "author", "title", "summary", "description", "created_on"],
};

const outNewsComment: JsonSchema = {
  type: "object",
  properties: { id: { type: "integer" }, author: outIdName, content: { type: "string" } },
  required: ["id", "author", "content"],
};

const outNews: JsonSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    project: outIdName,
    author: outIdName,
    title: { type: "string" },
    summary: { type: "string" },
    description: { type: "string" },
    created_on: { type: "string", format: "date-time" },
    attachments: { type: "array", items: outAttachment },
    comments: {
      description:
        "Redmine orders comments by creation time, oldest first by default. This client keeps that order whatever the current user's `comments_sorting` preference; with `normalize: false`, a `desc` preference reverses it.",
      type: "array",
      items: outNewsComment,
    },
  },
  required: ["id", "project", "author", "title", "description", "created_on"],
};

const outVersionSummary: JsonSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    project: outIdName,
    name: { type: "string" },
    description: { type: ["string", "null"] },
    status: { type: "string", enum: ["open", "locked", "closed"] },
    due_date: { type: ["string", "null"], format: "date" },
    sharing: { type: "string", enum: ["none", "descendants", "hierarchy", "tree", "system"] },
    wiki_page_title: { type: ["string", "null"] },
    custom_fields: {
      description: "Visible custom-field values. Omitted when no custom fields are visible.",
      type: "array",
      items: outCustomFieldValue,
    },
    created_on: { type: "string", format: "date-time" },
    updated_on: { type: "string", format: "date-time" },
  },
  required: [
    "id",
    "project",
    "name",
    "description",
    "status",
    "due_date",
    "sharing",
    "wiki_page_title",
    "created_on",
    "updated_on",
  ],
};

const outVersion: JsonSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    project: outIdName,
    name: { type: "string" },
    description: { type: ["string", "null"] },
    status: { type: "string", enum: ["open", "locked", "closed"] },
    due_date: { type: ["string", "null"], format: "date" },
    sharing: { type: "string", enum: ["none", "descendants", "hierarchy", "tree", "system"] },
    wiki_page_title: { type: ["string", "null"] },
    estimated_hours: {
      description: "Returned when the current user can view spent time in the version's project.",
      type: "number",
    },
    spent_hours: {
      description: "Returned when the current user can view spent time in the version's project.",
      type: "number",
    },
    custom_fields: {
      description: "Visible custom-field values. Omitted when no custom fields are visible.",
      type: "array",
      items: outCustomFieldValue,
    },
    created_on: { type: "string", format: "date-time" },
    updated_on: { type: "string", format: "date-time" },
  },
  required: [
    "id",
    "project",
    "name",
    "description",
    "status",
    "due_date",
    "sharing",
    "wiki_page_title",
    "created_on",
    "updated_on",
  ],
};

const outWikiPageSummary: JsonSchema = {
  type: "object",
  properties: {
    title: { type: "string" },
    parent: { type: "object", properties: { title: { type: "string" } }, required: ["title"] },
    version: { type: "integer" },
    project: outIdName,
    created_on: { type: "string", format: "date-time" },
    updated_on: { type: "string", format: "date-time" },
  },
  required: ["title", "version", "created_on", "updated_on"],
};

const outWikiPage: JsonSchema = {
  type: "object",
  properties: {
    title: { type: "string" },
    parent: { type: "object", properties: { title: { type: "string" } }, required: ["title"] },
    text: { type: "string" },
    version: { type: "integer" },
    author: outIdName,
    comments: { type: ["string", "null"] },
    project: outIdName,
    created_on: { type: "string", format: "date-time" },
    updated_on: { type: "string", format: "date-time" },
    attachments: { type: "array", items: outAttachment },
  },
  required: ["title", "text", "version", "author", "comments", "created_on", "updated_on"],
};

const outQuery: JsonSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    name: { type: "string" },
    is_public: { type: "boolean" },
    project_id: { type: ["integer", "null"] },
  },
  required: ["id", "name", "is_public", "project_id"],
};

const outIssueStatus: JsonSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    name: { type: "string" },
    is_closed: { type: "boolean" },
    description: { type: ["string", "null"] },
  },
  required: ["id", "name", "is_closed", "description"],
};

const outTracker: JsonSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    name: { type: "string" },
    default_status: outIdName,
    description: { type: ["string", "null"] },
    enabled_standard_fields: { type: "array", items: { type: "string" } },
  },
  required: ["id", "name", "default_status", "description", "enabled_standard_fields"],
};

const outIssueCategory: JsonSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    project: outIdName,
    name: { type: "string" },
    assigned_to: outIdName,
  },
  required: ["id", "project", "name"],
};

const outIssuePriority: JsonSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    name: { type: "string" },
    is_default: { type: "boolean" },
    active: { type: "boolean" },
    custom_fields: {
      description: "Visible custom-field values. Omitted when no custom fields are visible.",
      type: "array",
      items: outCustomFieldValue,
    },
  },
  required: ["id", "name", "is_default", "active"],
};

const outTimeEntryActivity: JsonSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    name: { type: "string" },
    is_default: { type: "boolean" },
    active: { type: "boolean" },
    custom_fields: {
      description: "Visible custom-field values. Omitted when no custom fields are visible.",
      type: "array",
      items: outCustomFieldValue,
    },
  },
  required: ["id", "name", "is_default", "active"],
};

const outDocumentCategory: JsonSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    name: { type: "string" },
    is_default: { type: "boolean" },
    active: { type: "boolean" },
    custom_fields: {
      description: "Visible custom-field values. Omitted when no custom fields are visible.",
      type: "array",
      items: outCustomFieldValue,
    },
  },
  required: ["id", "name", "is_default", "active"],
};

const outRole: JsonSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    name: { type: "string" },
    assignable: { type: "boolean" },
    issues_visibility: { type: "string" },
    time_entries_visibility: { type: "string" },
    users_visibility: { type: "string" },
    permissions: { type: "array", items: { type: "string" } },
  },
  required: [
    "id",
    "name",
    "assignable",
    "issues_visibility",
    "time_entries_visibility",
    "users_visibility",
    "permissions",
  ],
};

const outGroupSummary: JsonSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    name: { type: "string" },
    builtin: { type: "string" },
    custom_fields: {
      description: "Visible custom-field values. Omitted when no custom fields are visible.",
      type: "array",
      items: outCustomFieldValue,
    },
  },
  required: ["id", "name"],
};

const outGroup: JsonSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    name: { type: "string" },
    builtin: { type: "string" },
    custom_fields: {
      description: "Visible custom-field values. Omitted when no custom fields are visible.",
      type: "array",
      items: outCustomFieldValue,
    },
    users: {
      description:
        "Included when requested, except for the built-in Anonymous and Non member groups.",
      type: "array",
      items: outIdName,
    },
    memberships: {
      description:
        "Project memberships visible to the current user. Memberships in archived projects are excluded.",
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "integer" },
          project: outIdName,
          roles: { type: "array", items: outMembershipRole },
        },
        required: ["id", "project", "roles"],
      },
    },
  },
  required: ["id", "name"],
};

const outCustomField: JsonSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    name: { type: "string" },
    description: { type: ["string", "null"] },
    customized_type: {
      type: "string",
      enum: [
        "issue",
        "time_entry",
        "project",
        "version",
        "document",
        "user",
        "group",
        "time_entry_activity",
        "issue_priority",
        "document_category",
      ],
    },
    field_format: {
      type: "string",
      enum: [
        "enumeration",
        "string",
        "version",
        "attachment",
        "user",
        "list",
        "link",
        "float",
        "int",
        "date",
        "bool",
        "text",
        "progressbar",
      ],
    },
    regexp: { type: "string" },
    min_length: { type: ["integer", "null"] },
    max_length: { type: ["integer", "null"] },
    is_required: { type: "boolean" },
    is_for_all: { type: "boolean" },
    is_filter: { type: "boolean" },
    searchable: { type: "boolean" },
    multiple: { type: "boolean" },
    default_value: { type: ["string", "null"] },
    default_value_mode: {
      description:
        "Only returned for date custom fields. When date_offset, default_value holds the offset in days from the current date.",
      type: "string",
      enum: ["fixed_date", "date_offset"],
    },
    visible: { type: "boolean" },
    editable: { type: "boolean" },
    projects: { description: "Returned for issue custom fields.", type: "array", items: outIdName },
    trackers: { description: "Returned for issue custom fields.", type: "array", items: outIdName },
    roles: {
      description: "Returned for issue, time-entry, project and version custom fields.",
      type: "array",
      items: outIdName,
    },
    possible_values: {
      description: "Returned when the field format exposes a nonempty list of possible values.",
      type: "array",
      items: {
        type: "object",
        properties: { value: { type: "string" }, label: { type: "string" } },
        required: ["value", "label"],
      },
    },
  },
  required: [
    "id",
    "name",
    "description",
    "customized_type",
    "field_format",
    "regexp",
    "min_length",
    "max_length",
    "is_required",
    "is_filter",
    "searchable",
    "multiple",
    "default_value",
    "visible",
    "editable",
  ],
};

const outSearch: JsonSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    title: { type: "string" },
    type: { type: "string" },
    url: { type: "string" },
    description: { type: ["string", "null"] },
    datetime: { type: "string", format: "date-time" },
  },
  required: ["id", "title", "type", "url", "description", "datetime"],
};

const outFile: JsonSchema = {
  type: "object",
  properties: {
    id: { type: "integer" },
    filename: { type: "string" },
    filesize: { type: "integer" },
    content_type: { type: ["string", "null"] },
    description: { type: ["string", "null"] },
    content_url: { type: "string" },
    thumbnail_url: { type: "string" },
    author: outIdName,
    created_on: { type: "string", format: "date-time" },
    version: outIdName,
    digest: { type: "string" },
    downloads: { type: "integer" },
  },
  required: [
    "id",
    "filename",
    "filesize",
    "content_type",
    "description",
    "content_url",
    "author",
    "created_on",
    "digest",
    "downloads",
  ],
};

/** One entry per generated namespace method, in spec order. */
export const CATALOG: ReadonlyArray<CatalogEntry> = [
  {
    id: "getIssues",
    namespace: "issues",
    verb: "list",
    title: "List issues",
    description:
      "Lists visible issues. Without `query_id` or a `status_id` filter, only open issues are returned.\nAvailable filters depend on the project modules, enabled core fields, custom fields and the current user's permissions.",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Issues#Listing-issues",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        include: {
          type: "array",
          items: { type: "string", enum: ["attachments", "relations"] },
          description:
            "List of associated data to include for each issue.\nValues: `attachments` (file attachments), `relations` (issue relations)",
        },
        query_id: {
          type: "integer",
          description:
            "ID of a saved query of this list type. Its filters and sort order apply, and `sort` overrides the order. Next to it, `where` may hold only a `project_id` of one project, which a project's saved query needs.",
        },
        where: {
          description:
            'Filters keyed by Redmine filter name. A value or an array means equals any of them. An object with one operator picks another comparison: {not: value or array}, {gte: value}, {lte: value}, {between: [from, to]}, {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value. Every filter also takes {raw: "..."} in Redmine\'s own syntax, such as a relative date. Dates are YYYY-MM-DD. Timestamps are UTC to the second, such as 2026-10-31T08:00:00Z. A lower bound on a time also matches the second before it.',
          type: "object",
          properties: {
            issue_id: {
              description:
                'Filter by issue ID.\nValue: id.\nAccepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value`\nOperators: `=` (default), `>=`, `<=`, `><` (between, pipe-separated), `*` (any), `!*` (none)\nFor equality, separate multiple IDs with commas.\nExamples: `1`, `1,2`, `>=100`, `><1|100`",
                },
                opGte,
                opLte,
                opBetween,
                opAny,
                opNone,
              ],
            },
            project_id: {
              description:
                'Filter by project. One id or identifier also matches subprojects by default; two or more ids do not, and {not: id} excludes only that project. An identifier works only alone.\nValue: id, `mine` for projects where current user is a member, `bookmarks` for bookmarked projects.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal)\nSpecial values: `mine` (projects where current user is a member), `bookmarks` (bookmarked projects)\nExamples: `1|2`, `mine`, `!mine`",
                },
                opNot,
              ],
            },
            subproject_id: {
              description:
                'Filter by subproject. Needs one project_id.\nValue: id.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal), `*` (any), `!*` (none)\nExamples: `1|2`, `*`, `!*`\nAvailable only for a project with subprojects.",
                },
                opNot,
                opAny,
                opNone,
              ],
            },
            tracker_id: {
              description:
                'Filter by tracker.\nValue: id.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal), `ev` (has ever been), `!ev` (has never been), `cf` (changed from)\nExamples: `1|2`, `!3`",
                },
                opNot,
              ],
            },
            status_id: {
              description:
                'Filter by issue status.\nValue: id, `open`, `closed`, `any` alone.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `o` (open), `=` (default), `!` (not equal), `c` (closed), `*` (any), `ev` (has ever been), `!ev` (has never been), `cf` (changed from)\nExamples: `o`, `1|2`, `c`, `!3`",
                },
                opNot,
                opAny,
              ],
            },
            priority_id: {
              description:
                'Filter by priority.\nValue: id.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal), `ev` (has ever been), `!ev` (has never been), `cf` (changed from)\nExamples: `1|2`, `!3`",
                },
                opNot,
              ],
            },
            assigned_to_id: {
              description:
                'Filter by assignee.\nValue: id, `me` for current user and their groups.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal), `*` (any), `!*` (none), `ev` (has ever been), `!ev` (has never been), `cf` (changed from)\nSpecial values: `me` (current user and their groups)\nExamples: `1`, `me`, `!*`, `!me`",
                },
                opNot,
                opAny,
                opNone,
              ],
            },
            author_id: {
              description:
                'Filter by author.\nValue: id, `me` for current user.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal)\nSpecial values: `me` (current user)\nExamples: `1`, `me`, `!me`",
                },
                opNot,
              ],
            },
            "author.group": {
              description:
                "Filter by author's group.\nValue: group id.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {raw: \"...\"} in Redmine's own syntax, such as a relative date.",
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal)\nExamples: `1|2`",
                },
                opNot,
              ],
            },
            "author.role": {
              description:
                "Filter by the author's project role.\nValue: role id.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {raw: \"...\"} in Redmine's own syntax, such as a relative date.",
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (any listed role, default), `!` (none of the listed roles)\nExamples: `1|2`",
                },
                opNot,
              ],
            },
            member_of_group: {
              description:
                "Filter by assignee's group membership.\nValue: group id.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: \"...\"} in Redmine's own syntax, such as a relative date.",
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal), `*` (any), `!*` (none)\nExamples: `1`, `*`",
                },
                opNot,
                opAny,
                opNone,
              ],
            },
            assigned_to_role: {
              description:
                "Filter by the assignee's project role.\nValue: role id.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: \"...\"} in Redmine's own syntax, such as a relative date.",
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (any listed role, default), `!` (none of the listed roles), `*` (project member), `!*` (no project membership)\nUnassigned issues match `!` and `!*`.\nExamples: `1`, `*`",
                },
                opNot,
                opAny,
                opNone,
              ],
            },
            fixed_version_id: {
              description:
                'Filter by target version.\nValue: id.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal), `*` (any), `!*` (none), `ev` (has ever been), `!ev` (has never been), `cf` (changed from)\nExamples: `1|2`, `!*`",
                },
                opNot,
                opAny,
                opNone,
              ],
            },
            "fixed_version.due_date": {
              description:
                "Filter by target version's due date.\nValue: date.\nAccepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: \"...\"} in Redmine's own syntax, such as a relative date.",
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `<operator>[value]`\nOperators: `=` (on date), `>=` (on or after), `<=` (on or before), `><` (between, pipe-separated), `t` (today), `ld` (yesterday), `nd` (tomorrow), `w` (this week), `lw` (last week), `l2w` (last 2 weeks), `nw` (next week), `m` (this month), `lm` (last month), `nm` (next month), `y` (this year), `t-` (n days ago), `>t-` (on or after n days ago), `<t-` (on or before n days ago), `><t-` (from n days ago through today), `t+` (in n days), `>t+` (on or after n days from now), `<t+` (on or before n days from now), `><t+` (from today through n days from now), `*` (any), `!*` (none)\nExamples: `>=2024-01-01`, `t`, `>t-7`",
                },
                opGte,
                opLte,
                opBetween,
                opAny,
                opNone,
              ],
            },
            "fixed_version.status": {
              description:
                "Filter by target version's status.\nValue: `open`, `locked`, `closed`.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {raw: \"...\"} in Redmine's own syntax, such as a relative date.",
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal)\nValues: `open`, `locked`, `closed`\nExamples: `open`, `open|locked`, `!closed`",
                },
                opNot,
              ],
            },
            category_id: {
              description:
                'Filter by category. Needs one project_id.\nValue: id.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal), `*` (any), `!*` (none), `ev` (has ever been), `!ev` (has never been), `cf` (changed from)\nExamples: `1|2`, `!*`\nAvailable only in a project context.",
                },
                opNot,
                opAny,
                opNone,
              ],
            },
            parent_id: {
              description:
                'Filter by parent issue.\nValue: id, {contains: id} for a parent at any depth.\nAccepts a value, an array meaning any of them, or one of {contains: id}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value`\nOperators: `=` (has the specified parent, default), `~` (is a descendant of the specified issue), `*` (any parent), `!*` (no parent)\nFor `=` and `~`, separate multiple IDs with commas.\nExamples: `123`, `123,456`, `~123,456`, `*`, `!*`",
                },
                opContainsId,
                opAny,
                opNone,
              ],
            },
            child_id: {
              description:
                'Filter by child issue.\nValue: id, {contains: id} for a child at any depth.\nAccepts a value, an array meaning any of them, or one of {contains: id}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value`\nOperators: `=` (has the specified child, default), `~` (is an ancestor of the specified issue), `*` (any child), `!*` (no children)\nFor `=`, separate multiple IDs with commas. For `~`, use one ID.\nExamples: `123`, `123,456`, `~123`, `*`, `!*`",
                },
                opContainsId,
                opAny,
                opNone,
              ],
            },
            subject: {
              description:
                'Filter by subject.\nValue: text.\nAccepts a value, an array meaning any of them, or one of {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value`\nFor exact matching, omit the operator and separate multiple values with pipes (`|`). Redmine treats a leading `=` as text.\nOperators: `~` (contains), `!~` (not contains), `*~` (contains any word), `^` (starts with), `$` (ends with), `*` (any), `!*` (none)\nExamples: `~keyword`, `^prefix`",
                },
                opContains,
                opNotContains,
                opStartsWith,
                opEndsWith,
                opAny,
                opNone,
              ],
            },
            description: {
              description:
                'Filter by description.\nValue: text.\nAccepts a value, an array meaning any of them, or one of {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value`\nFor exact matching, omit the operator and separate multiple values with pipes (`|`). Redmine treats a leading `=` as text.\nOperators: `~` (contains), `!~` (not contains), `*~` (contains any word), `^` (starts with), `$` (ends with), `*` (any), `!*` (none)\nExamples: `~keyword`, `!~excluded`",
                },
                opContains,
                opNotContains,
                opStartsWith,
                opEndsWith,
                opAny,
                opNone,
              ],
            },
            notes: {
              description:
                'Filter by journal notes.\nValue: text.\nAccepts a value, an array meaning any of them, or one of {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value`\nFor exact matching, omit the operator and separate multiple values with pipes (`|`). Redmine treats a leading `=` as text.\nOperators: `~` (contains), `!~` (not contains), `*~` (contains any word), `^` (starts with), `$` (ends with), `*` (any), `!*` (none)\nExamples: `~keyword`",
                },
                opContains,
                opNotContains,
                opStartsWith,
                opEndsWith,
                opAny,
                opNone,
              ],
            },
            created_on: {
              description:
                'Filter by creation date or timestamp.\nValue: date.\nAccepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `<operator>[value]`\nOperators: `=` (on date), `>=` (on or after), `<=` (on or before), `><` (between, pipe-separated), `t` (today), `ld` (yesterday), `w` (this week), `lw` (last week), `l2w` (last 2 weeks), `m` (this month), `lm` (last month), `y` (this year), `t-` (n days ago), `>t-` (on or after n days ago), `<t-` (on or before n days ago), `><t-` (from n days ago through today), `*` (any), `!*` (none)\nTimestamp filters with a lower bound may also return issues from the preceding second.\nExamples: `>=2024-01-01`, `>=2024-01-01T08:00:00Z`, `t`, `>t-7`, `lm`",
                },
                opGte,
                opLte,
                opBetween,
                opAny,
                opNone,
              ],
            },
            updated_on: {
              description:
                'Filter by last updated date or timestamp.\nValue: date.\nAccepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `<operator>[value]`\nOperators: `=` (on date), `>=` (on or after), `<=` (on or before), `><` (between, pipe-separated), `t` (today), `ld` (yesterday), `w` (this week), `lw` (last week), `l2w` (last 2 weeks), `m` (this month), `lm` (last month), `y` (this year), `t-` (n days ago), `>t-` (on or after n days ago), `<t-` (on or before n days ago), `><t-` (from n days ago through today), `*` (any), `!*` (none)\nTimestamp filters with a lower bound may also return issues from the preceding second.\nExamples: `>=2024-01-01`, `>=2024-01-01T08:00:00Z`, `t`, `>t-7`, `lm`\nFor this field, `*` means updated after creation and `!*` means never updated after creation.",
                },
                opGte,
                opLte,
                opBetween,
                opAny,
                opNone,
              ],
            },
            closed_on: {
              description:
                'Filter by closed date or timestamp.\nValue: date.\nAccepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `<operator>[value]`\nOperators: `=` (on date), `>=` (on or after), `<=` (on or before), `><` (between, pipe-separated), `t` (today), `ld` (yesterday), `w` (this week), `lw` (last week), `l2w` (last 2 weeks), `m` (this month), `lm` (last month), `y` (this year), `t-` (n days ago), `>t-` (on or after n days ago), `<t-` (on or before n days ago), `><t-` (from n days ago through today), `*` (any), `!*` (none)\nTimestamp filters with a lower bound may also return issues from the preceding second.\nExamples: `>=2024-01-01`, `>=2024-01-01T08:00:00Z`, `t`, `>t-7`, `lm`",
                },
                opGte,
                opLte,
                opBetween,
                opAny,
                opNone,
              ],
            },
            start_date: {
              description:
                'Filter by start date.\nValue: date.\nAccepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `<operator>[value]`\nOperators: `=` (on date), `>=` (on or after), `<=` (on or before), `><` (between, pipe-separated), `t` (today), `ld` (yesterday), `nd` (tomorrow), `w` (this week), `lw` (last week), `l2w` (last 2 weeks), `nw` (next week), `m` (this month), `lm` (last month), `nm` (next month), `y` (this year), `t-` (n days ago), `>t-` (on or after n days ago), `<t-` (on or before n days ago), `><t-` (from n days ago through today), `t+` (in n days), `>t+` (on or after n days from now), `<t+` (on or before n days from now), `><t+` (from today through n days from now), `*` (any), `!*` (none)\nExamples: `>=2024-01-01`, `t`, `>t-7`",
                },
                opGte,
                opLte,
                opBetween,
                opAny,
                opNone,
              ],
            },
            due_date: {
              description:
                'Filter by due date.\nValue: date.\nAccepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `<operator>[value]`\nOperators: `=` (on date), `>=` (on or after), `<=` (on or before), `><` (between, pipe-separated), `t` (today), `ld` (yesterday), `nd` (tomorrow), `w` (this week), `lw` (last week), `l2w` (last 2 weeks), `nw` (next week), `m` (this month), `lm` (last month), `nm` (next month), `y` (this year), `t-` (n days ago), `>t-` (on or after n days ago), `<t-` (on or before n days ago), `><t-` (from n days ago through today), `t+` (in n days), `>t+` (on or after n days from now), `<t+` (on or before n days from now), `><t+` (from today through n days from now), `*` (any), `!*` (none)\nExamples: `>=2024-01-01`, `t`, `>t-7`",
                },
                opGte,
                opLte,
                opBetween,
                opAny,
                opNone,
              ],
            },
            estimated_hours: {
              description:
                'Filter by estimated hours.\nValue: number.\nAccepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value`\nOperators: `=` (default), `>=`, `<=`, `><` (between, pipe-separated), `*` (any), `!*` (none)\nValues can be decimal hours (`1.5`), hours and minutes (`1:30` or `1h30`), or minutes (`90m`).\nExamples: `>=5`, `><1:30|2:30`, `!*`",
                },
                opGte,
                opLte,
                opBetween,
                opAny,
                opNone,
              ],
            },
            spent_time: {
              description:
                'Filter by total spent time.\nValue: number.\nAccepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value`\nOperators: `=` (default), `>=`, `<=`, `><` (between, pipe-separated), `*` (any), `!*` (none)\nValues can be decimal hours (`1.5`), hours and minutes (`1:30` or `1h30`), or minutes (`90m`).\nExamples: `>=5`, `><1:30|2:30`, `!*`\nRequires permission to view spent time.",
                },
                opGte,
                opLte,
                opBetween,
                opAny,
                opNone,
              ],
            },
            done_ratio: {
              description:
                'Filter by done ratio (percentage).\nValue: number.\nAccepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value`\nOperators: `=` (default), `>=`, `<=`, `><` (between, pipe-separated), `*` (any), `!*` (none)\nFor equality, separate multiple percentages with commas.\nExamples: `30,40`, `>=50`, `><0|99`, `100`",
                },
                opGte,
                opLte,
                opBetween,
                opAny,
                opNone,
              ],
            },
            is_private: {
              description:
                'Filter by private flag.\nValue: `1` for private, `0` for not private.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value`\nOperators: `=` (default), `!` (not equal)\nValues: `1` (private), `0` (not private)\nExamples: `1`, `0`\nAvailable only when the current user can view private issues.",
                },
                opNot,
              ],
            },
            attachment: {
              description:
                'Filter by attachment filename.\nValue: text.\nAccepts a value, an array meaning any of them, or one of {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `<operator>value`\nOperators: `~` (contains), `!~` (not contains), `*~` (contains any word), `^` (starts with), `$` (ends with), `*` (any), `!*` (none)\nExamples: `~report`, `$.pdf`",
                },
                opContains,
                opNotContains,
                opStartsWith,
                opEndsWith,
                opAny,
                opNone,
              ],
            },
            attachment_description: {
              description:
                'Filter by attachment description.\nValue: text.\nAccepts a value, an array meaning any of them, or one of {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `<operator>value`\nOperators: `~` (contains), `!~` (not contains), `*~` (contains any word), `^` (starts with), `$` (ends with), `*` (any), `!*` (none)\nExamples: `~screenshot`",
                },
                opContains,
                opNotContains,
                opStartsWith,
                opEndsWith,
                opAny,
                opNone,
              ],
            },
            watcher_id: {
              description:
                'Filter by watcher.\nValue: id, `me` for current user and their groups.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal)\nSpecial values: `me` (current user and their groups)\nExamples: `1`, `me`, `!me`\nAvailable only to logged-in users.",
                },
                opNot,
              ],
            },
            updated_by: {
              description:
                'Filter by user who updated the issue.\nValue: id, `me` for current user.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal)\nSpecial values: `me` (current user)\nExamples: `1`, `me`",
                },
                opNot,
              ],
            },
            last_updated_by: {
              description:
                'Filter by user who last updated the issue.\nValue: id, `me` for current user.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal)\nSpecial values: `me` (current user)\nExamples: `1`, `me`",
                },
                opNot,
              ],
            },
            "project.status": {
              description:
                'Filter by project status. Ignored next to one `project_id` without subprojects.\nValue: `1` for active, `5` for closed.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal)\nValues: `1` (active), `5` (closed)\nExamples: `1`, `!5`",
                },
                opNot,
              ],
            },
            relates: {
              description:
                'Filter by `relates to`.\nValue: issue id.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Operators: `=` (default), `!`, `=p`, `=!p`, `!p`, `*o`, `!o`, `*`, `!*`\nRelation filter expression.\nFor `=` (default) and `!`, provide comma-separated issue IDs; pipes do not form an equality list.\nUse `=pPROJECT_ID` for a relation to an issue in that project, `=!pPROJECT_ID` for a relation to an issue outside that project, or `!pPROJECT_ID` for no relation to an issue in that project.\nUse `*o` for a relation to an open issue, `!o` for no relation to an open issue, `*` for any relation, or `!*` for none.",
                },
                opNot,
                opAny,
                opNone,
              ],
            },
            duplicates: {
              description:
                'Filter by `duplicates`.\nValue: issue id.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Operators: `=` (default), `!`, `=p`, `=!p`, `!p`, `*o`, `!o`, `*`, `!*`\nRelation filter expression.\nFor `=` (default) and `!`, provide comma-separated issue IDs; pipes do not form an equality list.\nUse `=pPROJECT_ID` for a relation to an issue in that project, `=!pPROJECT_ID` for a relation to an issue outside that project, or `!pPROJECT_ID` for no relation to an issue in that project.\nUse `*o` for a relation to an open issue, `!o` for no relation to an open issue, `*` for any relation, or `!*` for none.",
                },
                opNot,
                opAny,
                opNone,
              ],
            },
            duplicated: {
              description:
                'Filter by `duplicated by`.\nValue: issue id.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Operators: `=` (default), `!`, `=p`, `=!p`, `!p`, `*o`, `!o`, `*`, `!*`\nRelation filter expression.\nFor `=` (default) and `!`, provide comma-separated issue IDs; pipes do not form an equality list.\nUse `=pPROJECT_ID` for a relation to an issue in that project, `=!pPROJECT_ID` for a relation to an issue outside that project, or `!pPROJECT_ID` for no relation to an issue in that project.\nUse `*o` for a relation to an open issue, `!o` for no relation to an open issue, `*` for any relation, or `!*` for none.",
                },
                opNot,
                opAny,
                opNone,
              ],
            },
            blocks: {
              description:
                'Filter by `blocks`.\nValue: issue id.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Operators: `=` (default), `!`, `=p`, `=!p`, `!p`, `*o`, `!o`, `*`, `!*`\nRelation filter expression.\nFor `=` (default) and `!`, provide comma-separated issue IDs; pipes do not form an equality list.\nUse `=pPROJECT_ID` for a relation to an issue in that project, `=!pPROJECT_ID` for a relation to an issue outside that project, or `!pPROJECT_ID` for no relation to an issue in that project.\nUse `*o` for a relation to an open issue, `!o` for no relation to an open issue, `*` for any relation, or `!*` for none.",
                },
                opNot,
                opAny,
                opNone,
              ],
            },
            blocked: {
              description:
                'Filter by `blocked by`.\nValue: issue id.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Operators: `=` (default), `!`, `=p`, `=!p`, `!p`, `*o`, `!o`, `*`, `!*`\nRelation filter expression.\nFor `=` (default) and `!`, provide comma-separated issue IDs; pipes do not form an equality list.\nUse `=pPROJECT_ID` for a relation to an issue in that project, `=!pPROJECT_ID` for a relation to an issue outside that project, or `!pPROJECT_ID` for no relation to an issue in that project.\nUse `*o` for a relation to an open issue, `!o` for no relation to an open issue, `*` for any relation, or `!*` for none.",
                },
                opNot,
                opAny,
                opNone,
              ],
            },
            precedes: {
              description:
                'Filter by `precedes`.\nValue: issue id.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Operators: `=` (default), `!`, `=p`, `=!p`, `!p`, `*o`, `!o`, `*`, `!*`\nRelation filter expression.\nFor `=` (default) and `!`, provide comma-separated issue IDs; pipes do not form an equality list.\nUse `=pPROJECT_ID` for a relation to an issue in that project, `=!pPROJECT_ID` for a relation to an issue outside that project, or `!pPROJECT_ID` for no relation to an issue in that project.\nUse `*o` for a relation to an open issue, `!o` for no relation to an open issue, `*` for any relation, or `!*` for none.",
                },
                opNot,
                opAny,
                opNone,
              ],
            },
            follows: {
              description:
                'Filter by `follows`.\nValue: issue id.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Operators: `=` (default), `!`, `=p`, `=!p`, `!p`, `*o`, `!o`, `*`, `!*`\nRelation filter expression.\nFor `=` (default) and `!`, provide comma-separated issue IDs; pipes do not form an equality list.\nUse `=pPROJECT_ID` for a relation to an issue in that project, `=!pPROJECT_ID` for a relation to an issue outside that project, or `!pPROJECT_ID` for no relation to an issue in that project.\nUse `*o` for a relation to an open issue, `!o` for no relation to an open issue, `*` for any relation, or `!*` for none.",
                },
                opNot,
                opAny,
                opNone,
              ],
            },
            copied_to: {
              description:
                'Filter by `copied to`.\nValue: issue id.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Operators: `=` (default), `!`, `=p`, `=!p`, `!p`, `*o`, `!o`, `*`, `!*`\nRelation filter expression.\nFor `=` (default) and `!`, provide comma-separated issue IDs; pipes do not form an equality list.\nUse `=pPROJECT_ID` for a relation to an issue in that project, `=!pPROJECT_ID` for a relation to an issue outside that project, or `!pPROJECT_ID` for no relation to an issue in that project.\nUse `*o` for a relation to an open issue, `!o` for no relation to an open issue, `*` for any relation, or `!*` for none.",
                },
                opNot,
                opAny,
                opNone,
              ],
            },
            copied_from: {
              description:
                'Filter by `copied from`.\nValue: issue id.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Operators: `=` (default), `!`, `=p`, `=!p`, `!p`, `*o`, `!o`, `*`, `!*`\nRelation filter expression.\nFor `=` (default) and `!`, provide comma-separated issue IDs; pipes do not form an equality list.\nUse `=pPROJECT_ID` for a relation to an issue in that project, `=!pPROJECT_ID` for a relation to an issue outside that project, or `!pPROJECT_ID` for no relation to an issue in that project.\nUse `*o` for a relation to an open issue, `!o` for no relation to an open issue, `*` for any relation, or `!*` for none.",
                },
                opNot,
                opAny,
                opNone,
              ],
            },
            any_searchable: {
              description:
                'Full-text search across all searchable fields.\nValue: text.\nAccepts a value, an array meaning any of them, or one of {contains: "text"}, {not_contains: "text"}, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `<operator>value`\nOperators: `~` (contains all words), `*~` (contains any word), `!~` (not contains)\nExamples: `~keyword`, `*~foo bar`",
                },
                opContains,
                opNotContains,
              ],
            },
          },
          patternProperties: {
            "^cf_\\d+$": {
              description:
                'Custom field by id, such as `cf_12`. Its format decides the operators.\nValue: per the field\'s format.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {gte: value}, {lte: value}, {between: [from, to]}, {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                opRaw,
                opNot,
                opGte,
                opLte,
                opBetween,
                opContains,
                opNotContains,
                opStartsWith,
                opEndsWith,
                opAny,
                opNone,
              ],
            },
          },
          additionalProperties: false,
        },
        sort: {
          type: "string",
          description:
            "Sort order: up to three comma-separated criteria of `field`, `field:asc` or `field:desc`. The default direction is ascending. Examples: `id:desc`, `status:desc,id`.",
        },
        pageSize: {
          description: "Items per request. Default 100, the server maximum.",
          type: "integer",
          minimum: 1,
        },
        paging: {
          description:
            '"keyset" walks by ascending id, immune to inserts and deletes during the walk. It conflicts with `sort` and `query_id`.',
          enum: ["offset", "keyset"],
        },
      },
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "list", schema: { ...outIssueSummary, $schema: DRAFT } },
  },
  {
    id: "createIssue",
    namespace: "issues",
    verb: "create",
    title: "Create issue",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Issues#Creating-an-issue",
    method: "POST",
    safety: "write",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        include: {
          type: "array",
          items: { type: "string", enum: ["attachments", "watchers"] },
          description:
            "List of issue associations to include in the 201 response.\nUse `attachments` for the attached files. If the request repeats a token in `uploads`, Redmine can list the same attachment more than once in the response.\nUse `watchers` for users watching the issue. This field requires the View watchers list permission.",
        },
        copy_from: {
          type: "integer",
          description:
            "ID of a visible issue to copy. The current user needs permission to copy issues.",
        },
        link_copy: {
          type: "integer",
          enum: [1],
          description:
            "Link the new issue to its source with a copied relation. Used with `copy_from`.",
        },
        copy_attachments: {
          type: "integer",
          enum: [1],
          description: "Copy attachments from the source issue. Used with `copy_from`.",
        },
        copy_subtasks: {
          type: "integer",
          enum: [1],
          description: "Copy visible subtasks from the source issue. Used with `copy_from`.",
        },
        project_id: { anyOf: [{ type: "integer" }, { type: "string" }] },
        tracker_id: { type: "integer" },
        status_id: { type: "integer" },
        priority_id: { type: "integer" },
        subject: {
          description:
            "Required when `copy_from` is omitted. During a copy, Redmine uses the source issue's subject if this field is omitted.",
          type: "string",
        },
        description: { type: ["string", "null"] },
        start_date: { type: ["string", "null"], format: "date" },
        due_date: { type: ["string", "null"], format: "date" },
        done_ratio: { type: "integer", minimum: 0, maximum: 100 },
        category_id: { type: ["integer", "null"] },
        fixed_version_id: { type: ["integer", "null"] },
        assigned_to_id: {
          description:
            "Assignee ID. Use `me` to assign the issue to the current user.\nIf the new issue has no assignee, Redmine checks the category default before the project default and skips unassignable defaults.\nWhen copying an issue, Redmine starts with the source assignee. Send `null` to clear that value and apply the default assignment rules.",
          anyOf: [{ type: ["integer", "null"] }, { type: "string", enum: ["me"] }],
        },
        parent_issue_id: {
          description: "Parent issue ID. Requires the Manage subtasks permission.",
          type: ["integer", "null"],
        },
        custom_fields: inCustomFields,
        custom_field_values: inCustomFieldValues,
        watcher_user_ids: {
          description:
            "IDs of users or regular groups to add as watchers. Requires the Add watchers permission.",
          type: "array",
          items: { type: "integer" },
        },
        is_private: {
          description:
            "Requires the Set issues public or private permission, or Set own issues public or private when the current user is the author.",
          type: "boolean",
        },
        estimated_hours: {
          description:
            "Duration as decimal hours or a string such as `1:30`, `1h30` or `90m`. Responses return numeric hours.",
          anyOf: [{ type: ["number", "null"] }, { type: "string" }],
        },
        uploads: inUploads,
      },
      required: ["project_id"],
      additionalProperties: false,
    },
    inlineUploads: "uploads",
    output: { kind: "item", schema: { ...outIssue, $schema: DRAFT }, optional: false },
  },
  {
    id: "deleteIssues",
    namespace: "issues",
    verb: "deleteMany",
    title: "Delete issues",
    description:
      "Deletes the selected issues and their subtasks. Unknown IDs are ignored if at least one issue is found. The current user must be allowed to delete every found issue.",
    docsUrl: null,
    method: "DELETE",
    safety: "idempotent",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        ids: {
          type: "array",
          items: { type: "integer" },
          description: "IDs of the records to delete.",
        },
        todo: {
          type: "string",
          enum: ["destroy", "nullify", "reassign"],
          description:
            "How to handle time entries on the deleted issues: `destroy` (default) deletes them, `nullify` keeps them without an issue when the time-tracking settings allow it, and `reassign` moves them to `reassign_to_id`. Redmine uses this option when the selected issues have positive total spent time.",
        },
        reassign_to_id: {
          type: "integer",
          description:
            "Destination issue ID for `todo=reassign`. The destination must not be one of the issues being deleted and must belong to the same project as the time entries being moved.",
        },
      },
      required: ["ids"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "getIssue",
    namespace: "issues",
    verb: "get",
    title: "Show issue",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Issues#Showing-an-issue",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        issue_id: { type: "integer" },
        include: {
          type: "array",
          items: {
            type: "string",
            enum: [
              "children",
              "attachments",
              "relations",
              "changesets",
              "journals",
              "watchers",
              "allowed_statuses",
            ],
          },
          description:
            "List of associated data to include in the response.\nValues: `children` (child issues and their descendants, limited to issues visible to the current user), `attachments` (file attachments), `relations` (issue relations), `changesets` (associated VCS changesets), `journals` (change history and notes), `watchers` (users watching the issue), `allowed_statuses` (status transitions available for the current user)\nThe `children` field is omitted for leaf issues. For non-leaf issues, it may be empty when none of their children are visible.",
        },
      },
      required: ["issue_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "item", schema: { ...outIssue, $schema: DRAFT }, optional: false },
  },
  {
    id: "updateIssue",
    namespace: "issues",
    verb: "update",
    title: "Update issue",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Issues#Updating-an-issue",
    method: "PUT",
    safety: "write",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        issue_id: { type: "integer" },
        project_id: { anyOf: [{ type: "integer" }, { type: "string" }] },
        tracker_id: { type: "integer" },
        status_id: { type: "integer" },
        priority_id: { type: "integer" },
        subject: { type: "string" },
        description: { type: ["string", "null"] },
        start_date: { type: ["string", "null"], format: "date" },
        due_date: { type: ["string", "null"], format: "date" },
        done_ratio: { type: "integer", minimum: 0, maximum: 100 },
        category_id: { type: ["integer", "null"] },
        fixed_version_id: { type: ["integer", "null"] },
        assigned_to_id: {
          description:
            'Assignee ID. Use `me` to assign the issue to the current user. Send `null` or `""` to clear it. The client sends `""` in place of `null`.',
          anyOf: [{ type: ["integer", "null"] }, { type: "string", enum: ["me", ""] }],
        },
        parent_issue_id: {
          description: "Parent issue ID. Requires the Manage subtasks permission.",
          type: ["integer", "null"],
        },
        custom_fields: inCustomFields,
        custom_field_values: inCustomFieldValues,
        is_private: {
          description:
            "Requires the Set issues public or private permission, or Set own issues public or private when the current user is the author.",
          type: "boolean",
        },
        estimated_hours: {
          description:
            "Duration as decimal hours or a string such as `1:30`, `1h30` or `90m`. Responses return numeric hours.",
          anyOf: [{ type: ["number", "null"] }, { type: "string" }],
        },
        notes: { type: "string" },
        private_notes: {
          description:
            "Mark the notes as private. Requires the Set notes as private permission. Private notes are visible to their author and users with the View private notes permission.",
          type: "boolean",
        },
        deleted_attachment_ids: {
          description: "IDs of existing attachments to remove from this issue.",
          type: "array",
          items: { type: "integer" },
        },
        uploads: inUploads,
      },
      required: ["issue_id"],
      additionalProperties: false,
    },
    inlineUploads: "uploads",
    output: { kind: "empty" },
  },
  {
    id: "deleteIssue",
    namespace: "issues",
    verb: "delete",
    title: "Delete issue",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Issues#Deleting-an-issue",
    method: "DELETE",
    safety: "idempotent",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        issue_id: { type: "integer" },
        todo: {
          type: "string",
          enum: ["destroy", "nullify", "reassign"],
          description:
            "How to handle time entries on the deleted issues: `destroy` (default) deletes them, `nullify` keeps them without an issue when the time-tracking settings allow it, and `reassign` moves them to `reassign_to_id`. Redmine uses this option when the selected issues have positive total spent time.",
        },
        reassign_to_id: {
          type: "integer",
          description:
            "Destination issue ID for `todo=reassign`. The destination must not be one of the issues being deleted and must belong to the same project as the time entries being moved.",
        },
      },
      required: ["issue_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "addWatcher",
    namespace: "issues",
    verb: "addWatcher",
    title: "Add watcher",
    description:
      "Adds a user or regular group as a watcher. Redmine skips unknown IDs, inactive users, and users who cannot view the issue. Redmine returns 204 even when it skips the watcher. A nonexistent issue returns 403.",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Issues#Adding-a-watcher",
    method: "POST",
    safety: "write",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        issue_id: { type: "integer" },
        user_id: { type: "integer" },
        user_ids: { type: "array", items: { type: "integer" } },
      },
      required: ["issue_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "removeWatcher",
    namespace: "issues",
    verb: "removeWatcher",
    title: "Remove watcher",
    description:
      "Removes the user or regular group identified by `user_id` as a watcher of the issue.",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Issues#Removing-a-watcher",
    method: "DELETE",
    safety: "idempotent",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: { issue_id: { type: "integer" }, user_id: { type: "integer" } },
      required: ["issue_id", "user_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "getProjects",
    namespace: "projects",
    verb: "list",
    title: "List projects",
    description:
      "Lists visible projects. The default status filter selects active projects. A saved query or explicit filters can select other statuses.",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Projects#Listing-projects",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        include: {
          type: "array",
          items: {
            type: "string",
            enum: [
              "trackers",
              "issue_categories",
              "time_entry_activities",
              "enabled_modules",
              "issue_custom_fields",
            ],
          },
          description:
            "List of associations to include for each project in the response.\nThe `trackers`, `issue_categories`, and `issue_custom_fields` fields require the View issues permission for the project.\nThe `time_entry_activities` field requires the View spent time permission for the project.\nAn association that meets the inclusion conditions appears as an empty array when it has no entries.",
        },
        query_id: {
          type: "integer",
          description:
            "ID of a saved query of this list type. Its filters and sort order apply, and `sort` overrides the order. Next to it, `where` must be empty.",
        },
        where: {
          description:
            'Filters keyed by Redmine filter name. A value or an array means equals any of them. An object with one operator picks another comparison: {not: value or array}, {gte: value}, {lte: value}, {between: [from, to]}, {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value. Every filter also takes {raw: "..."} in Redmine\'s own syntax, such as a relative date. Dates are YYYY-MM-DD. Timestamps are UTC to the second, such as 2026-10-31T08:00:00Z. A lower bound on a time also matches the second before it.',
          type: "object",
          properties: {
            status: {
              description:
                'Filter by project status.\nValue: `1` for active, `5` for closed.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal)\nValues: `1` (active), `5` (closed)\nExamples: `1`, `1|5`, `!1`",
                },
                opNot,
              ],
            },
            id: {
              description:
                'Filter by project ID.\nValue: id, `mine` for projects where current user is a member, `bookmarks` for bookmarked projects.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal)\nSpecial values: `mine` (projects where current user is a member), `bookmarks` (bookmarked projects)\nExamples: `1|2|3`, `mine`, `!mine`, `mine|bookmarks`",
                },
                opNot,
              ],
            },
            name: {
              description:
                'Filter by project name.\nValue: text.\nAccepts a value, an array meaning any of them, or one of {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value`\nFor exact matching, omit the operator and separate multiple values with pipes (`|`). Redmine treats a leading `=` as text.\nOperators: `~` (contains), `!~` (not contains), `*~` (contains any word), `^` (starts with), `$` (ends with), `*` (any), `!*` (none)\nExamples: `~keyword`, `^prefix`",
                },
                opContains,
                opNotContains,
                opStartsWith,
                opEndsWith,
                opAny,
                opNone,
              ],
            },
            description: {
              description:
                'Filter by project description.\nValue: text.\nAccepts a value, an array meaning any of them, or one of {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value`\nFor exact matching, omit the operator and separate multiple values with pipes (`|`). Redmine treats a leading `=` as text.\nOperators: `~` (contains), `!~` (not contains), `*~` (contains any word), `^` (starts with), `$` (ends with), `*` (any), `!*` (none)\nExamples: `~keyword`, `!~excluded`",
                },
                opContains,
                opNotContains,
                opStartsWith,
                opEndsWith,
                opAny,
                opNone,
              ],
            },
            parent_id: {
              description:
                'Filter by parent project.\nValue: id, `mine` for projects where current user is a member, `bookmarks` for bookmarked projects.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal), `*` (any, i.e. is a subproject), `!*` (none, i.e. is a root project)\nSpecial values: `mine` (projects where current user is a member), `bookmarks` (bookmarked projects)\nExamples: `1|2`, `mine`, `*`, `!*`",
                },
                opNot,
                opAny,
                opNone,
              ],
            },
            is_public: {
              description:
                'Filter by public/private status.\nValue: `1` for public, `0` for private.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value`\nOperators: `=` (default), `!` (not equal)\nValues: `1` (public), `0` (private)\nExamples: `1`, `!1`",
                },
                opNot,
              ],
            },
            created_on: {
              description:
                'Filter by creation date or timestamp.\nValue: date.\nAccepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value` or a standalone operator such as `t`\nOperators: `=` (on a date or timestamp, default), `>=` (on or after), `<=` (on or before), `><` (between, pipe-separated), `t` (today), `ld` (yesterday), `w` (this week), `lw` (last week), `l2w` (last 2 weeks), `m` (this month), `lm` (last month), `y` (this year), `t-` (n days ago), `>t-` (on or after n days ago), `<t-` (on or before n days ago), `><t-` (from n days ago through today), `*` (any), `!*` (none)\nA timestamp lower bound can also match values less than one second before the specified time.\nExamples: `>=2024-01-01`, `>=2024-01-01T08:00:00Z`, `><2024-01-01|2024-12-31`, `t`, `>t-7`, `lm`",
                },
                opGte,
                opLte,
                opBetween,
                opAny,
                opNone,
              ],
            },
            updated_on: {
              description:
                'Filter by last update date or timestamp.\nValue: date.\nAccepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value` or a standalone operator such as `t`\nOperators: `=` (on a date or timestamp, default), `>=` (on or after), `<=` (on or before), `><` (between, pipe-separated), `t` (today), `ld` (yesterday), `w` (this week), `lw` (last week), `l2w` (last 2 weeks), `m` (this month), `lm` (last month), `y` (this year), `t-` (n days ago), `>t-` (on or after n days ago), `<t-` (on or before n days ago), `><t-` (from n days ago through today), `*` (any), `!*` (none)\nA timestamp lower bound can also match values less than one second before the specified time.\nExamples: `>=2024-01-01`, `>=2024-01-01T08:00:00Z`, `><2024-01-01|2024-12-31`, `t`, `>t-7`, `lm`",
                },
                opGte,
                opLte,
                opBetween,
                opAny,
                opNone,
              ],
            },
          },
          patternProperties: {
            "^cf_\\d+$": {
              description:
                'Custom field by id, such as `cf_12`. Its format decides the operators.\nValue: per the field\'s format.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {gte: value}, {lte: value}, {between: [from, to]}, {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                opRaw,
                opNot,
                opGte,
                opLte,
                opBetween,
                opContains,
                opNotContains,
                opStartsWith,
                opEndsWith,
                opAny,
                opNone,
              ],
            },
          },
          additionalProperties: false,
        },
        sort: {
          type: "string",
          description:
            "Sort order: up to three comma-separated criteria of `field`, `field:asc`, or `field:desc`. The default direction is ascending.\nAvailable fields: `name`, `status`, `short_description`, `homepage`, `identifier`, `parent_id`, `is_public`, `created_on`, `updated_on`. Sortable custom-field columns use `cf_<id>`.\nExample: `name:desc`.",
        },
        pageSize: {
          description: "Items per request. Default 100, the server maximum.",
          type: "integer",
          minimum: 1,
        },
      },
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "list", schema: { ...outProjectSummary, $schema: DRAFT } },
  },
  {
    id: "createProject",
    namespace: "projects",
    verb: "create",
    title: "Create project",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Projects#Creating-a-project",
    method: "POST",
    safety: "write",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        include: {
          type: "array",
          items: {
            type: "string",
            enum: [
              "trackers",
              "issue_categories",
              "time_entry_activities",
              "enabled_modules",
              "issue_custom_fields",
            ],
          },
          description:
            "List of associations to include for each project in the response.\nThe `trackers`, `issue_categories`, and `issue_custom_fields` fields require the View issues permission for the project.\nThe `time_entry_activities` field requires the View spent time permission for the project.\nAn association that meets the inclusion conditions appears as an empty array when it has no entries.",
        },
        name: { type: "string" },
        identifier: {
          description:
            "Project identifier. If sequential project identifiers are enabled, Redmine generates an identifier when this field is omitted; otherwise this field is required.",
          type: "string",
        },
        description: { type: ["string", "null"] },
        homepage: { type: ["string", "null"] },
        is_public: {
          description:
            "Non-administrators can set this field only when the default role for new projects grants the Set project public or private permission.",
          type: "boolean",
        },
        parent_id: { type: ["integer", "null"] },
        inherit_members: {
          description:
            "Inherit members from the parent project. Applies only to subprojects (`parent_id` is set). Non-administrators can set this field only when the default role for new projects grants the Manage members permission.",
          type: "boolean",
        },
        default_assigned_to_id: {
          description: "Default assignee for new issues in this project. Set to null to clear.",
          type: ["integer", "null"],
        },
        default_version_id: {
          description:
            "Default target version for new issues in this project. Set to null to clear.",
          type: ["integer", "null"],
        },
        default_issue_query_id: {
          description:
            "Default saved query for the project's issue list page. Set to null to clear.",
          type: ["integer", "null"],
        },
        tracker_ids: {
          description: "IDs of trackers available in this project.",
          type: "array",
          items: { type: "integer" },
        },
        enabled_module_names: {
          description:
            "Enabled module names for this project.\nNon-administrators can set this field only when the default role for new projects grants the Select project modules permission.\nValues: `issue_tracking`, `time_tracking`, `news`, `documents`, `files`, `wiki`, `repository`, `boards`, `calendar`, `gantt`",
          type: "array",
          items: { type: "string" },
        },
        issue_custom_field_ids: {
          description:
            "IDs of issue custom fields enabled for this project. Custom fields with `is_for_all=true` are always available regardless of this setting.",
          type: "array",
          items: { type: "integer" },
        },
        custom_fields: inCustomFields,
        custom_field_values: inCustomFieldValues,
      },
      required: ["name"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "item", schema: { ...outProject, $schema: DRAFT }, optional: false },
  },
  {
    id: "getProject",
    namespace: "projects",
    verb: "get",
    title: "Show project",
    description:
      "Authenticated users, including administrators, receive 403 for archived projects.",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Projects#Showing-a-project",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        project_id: { anyOf: [{ type: "integer" }, { type: "string" }] },
        include: {
          type: "array",
          items: {
            type: "string",
            enum: [
              "trackers",
              "issue_categories",
              "time_entry_activities",
              "enabled_modules",
              "issue_custom_fields",
            ],
          },
          description:
            "List of associations to include for each project in the response.\nThe `trackers`, `issue_categories`, and `issue_custom_fields` fields require the View issues permission for the project.\nThe `time_entry_activities` field requires the View spent time permission for the project.\nAn association that meets the inclusion conditions appears as an empty array when it has no entries.",
        },
      },
      required: ["project_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "item", schema: { ...outProject, $schema: DRAFT }, optional: false },
  },
  {
    id: "updateProject",
    namespace: "projects",
    verb: "update",
    title: "Update project",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Projects#Updating-a-project",
    method: "PUT",
    safety: "write",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        project_id: { anyOf: [{ type: "integer" }, { type: "string" }] },
        identifier: {
          description:
            "Redmine accepts this field but ignores changes to an existing project's identifier.",
          type: "string",
        },
        name: { type: "string" },
        description: { type: ["string", "null"] },
        homepage: { type: ["string", "null"] },
        is_public: {
          description: "Requires the Set project public or private permission.",
          type: "boolean",
        },
        parent_id: { type: ["integer", "null"] },
        inherit_members: {
          description:
            "Inherit members from the parent project. Applies to subprojects. The current user needs the Manage members permission for this project and must be able to view its existing parent.",
          type: "boolean",
        },
        default_assigned_to_id: {
          description: "Default assignee for new issues in this project. Set to null to clear.",
          type: ["integer", "null"],
        },
        default_version_id: {
          description:
            "Default target version for new issues in this project. Set to null to clear.",
          type: ["integer", "null"],
        },
        default_issue_query_id: {
          description:
            "Default saved query for the project's issue list page. Set to null to clear.",
          type: ["integer", "null"],
        },
        tracker_ids: {
          description: "IDs of trackers available in this project.",
          type: "array",
          items: { type: "integer" },
        },
        enabled_module_names: {
          description:
            "Enabled module names for this project.\nRequires the Select project modules permission.\nValues: `issue_tracking`, `time_tracking`, `news`, `documents`, `files`, `wiki`, `repository`, `boards`, `calendar`, `gantt`",
          type: "array",
          items: { type: "string" },
        },
        issue_custom_field_ids: {
          description:
            "IDs of issue custom fields enabled for this project. Custom fields with `is_for_all=true` are always available regardless of this setting.",
          type: "array",
          items: { type: "integer" },
        },
        custom_fields: inCustomFields,
        custom_field_values: inCustomFieldValues,
      },
      required: ["project_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "deleteProject",
    namespace: "projects",
    verb: "delete",
    title: "Delete project",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Projects#Deleting-a-project",
    method: "DELETE",
    safety: "idempotent",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: { project_id: { anyOf: [{ type: "integer" }, { type: "string" }] } },
      required: ["project_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "archiveProject",
    namespace: "projects",
    verb: "archive",
    title: "Archive project",
    description:
      "Archives the selected project and all its descendants. Requires an administrator.",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Projects#Archiving-a-project",
    method: "PUT",
    safety: "write",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: { project_id: { anyOf: [{ type: "integer" }, { type: "string" }] } },
      required: ["project_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "unarchiveProject",
    namespace: "projects",
    verb: "unarchive",
    title: "Unarchive project",
    description:
      "Unarchives the selected project and its archived ancestors. Redmine restores the unarchived projects to closed status if the selected project has a closed ancestor and to active status otherwise. Requires an administrator.",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Projects#Unarchiving-a-project",
    method: "PUT",
    safety: "write",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: { project_id: { anyOf: [{ type: "integer" }, { type: "string" }] } },
      required: ["project_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "getMemberships",
    namespace: "memberships",
    verb: "list",
    title: "List memberships",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Memberships#GET",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        project_id: { anyOf: [{ type: "integer" }, { type: "string" }] },
        pageSize: {
          description: "Items per request. Default 100, the server maximum.",
          type: "integer",
          minimum: 1,
        },
      },
      required: ["project_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "list", schema: { ...outMembership, $schema: DRAFT } },
  },
  {
    id: "createMembership",
    namespace: "memberships",
    verb: "create",
    title: "Create membership",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Memberships#POST",
    method: "POST",
    safety: "write",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        project_id: { anyOf: [{ type: "integer" }, { type: "string" }] },
        user_id: { type: "integer" },
        role_ids: { type: "array", items: { type: "integer" } },
        user_ids: { type: "array", items: { type: "integer" } },
      },
      required: ["project_id", "role_ids"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "item", schema: { ...outMembership, $schema: DRAFT }, optional: false },
  },
  {
    id: "getMembership",
    namespace: "memberships",
    verb: "get",
    title: "Show membership",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Memberships#GET-2",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: { membership_id: { type: "integer" } },
      required: ["membership_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "item", schema: { ...outMembership, $schema: DRAFT }, optional: false },
  },
  {
    id: "updateMembership",
    namespace: "memberships",
    verb: "update",
    title: "Update membership",
    description:
      "Warning: an empty `role_ids` answers 422 but still deletes the membership. Redmine saves the role assignments at once and removes a member left without roles.",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Memberships#PUT",
    method: "PUT",
    safety: "write",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        membership_id: { type: "integer" },
        role_ids: {
          description:
            "Replaces the roles that the current user can manage. Inherited roles are preserved. If the update leaves no roles, the membership is removed and the response is 422.",
          type: "array",
          items: { type: "integer" },
        },
      },
      required: ["membership_id", "role_ids"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "deleteMembership",
    namespace: "memberships",
    verb: "delete",
    title: "Delete membership",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Memberships#DELETE",
    method: "DELETE",
    safety: "idempotent",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: { membership_id: { type: "integer" } },
      required: ["membership_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "closeProject",
    namespace: "projects",
    verb: "close",
    title: "Close project",
    description:
      "Changes the selected project and its descendants from active to closed. Requires the Close / reopen the project permission.",
    docsUrl: null,
    method: "PUT",
    safety: "write",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: { project_id: { anyOf: [{ type: "integer" }, { type: "string" }] } },
      required: ["project_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "reopenProject",
    namespace: "projects",
    verb: "reopen",
    title: "Reopen project",
    description:
      "Changes the selected project and its descendants from closed to active. Requires the Close / reopen the project permission.",
    docsUrl: null,
    method: "PUT",
    safety: "write",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: { project_id: { anyOf: [{ type: "integer" }, { type: "string" }] } },
      required: ["project_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "getUsers",
    namespace: "users",
    verb: "list",
    title: "List users",
    description:
      "Lists visible users. The default status filter selects active users. A saved query or explicit filters can select other statuses.\nRequires an administrator.",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Users#GET",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        include: {
          type: "array",
          items: { type: "string", enum: ["auth_source"] },
          description:
            "List of associated data to include for each user.\nValues: `auth_source` (authentication source information)",
        },
        name: {
          type: "string",
          description:
            "Search for a substring in the user's name, login, or email address.\nRedmine treats an operator prefix such as `~` or `!` as part of the search text.\nWith `query_id`, Redmine applies this search and replaces any saved `name` filter.\nExamples: `john`, `admin`",
        },
        group_id: {
          type: "string",
          description:
            "Filter by group membership using one group ID. Redmine applies the ID as an `=` filter on `is_member_of_group`.\nThis shortcut replaces any `is_member_of_group` filter in the request or saved query.",
        },
        query_id: {
          type: "integer",
          description:
            "ID of a saved query of this list type. Its filters and sort order apply, and `sort` overrides the order. Next to it, `where` must be empty.",
        },
        where: {
          description:
            'Filters keyed by Redmine filter name. A value or an array means equals any of them. An object with one operator picks another comparison: {not: value or array}, {gte: value}, {lte: value}, {between: [from, to]}, {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value. Every filter also takes {raw: "..."} in Redmine\'s own syntax, such as a relative date. Dates are YYYY-MM-DD. Timestamps are UTC to the second, such as 2026-10-31T08:00:00Z. A lower bound on a time also matches the second before it.',
          type: "object",
          properties: {
            status: {
              description:
                'Filter by user status.\nValue: `1` for active, `2` for registered, `3` for locked.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal), `*` (any), `!*` (none)\nValues: `1` (active), `2` (registered), `3` (locked)\nExamples: `1`, `1|2`, `!3`",
                },
                opNot,
                opAny,
                opNone,
              ],
            },
            auth_source_id: {
              description:
                'Filter by authentication source.\nValue: id.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal), `*` (any), `!*` (none)\nExamples: `1`, `!1`",
                },
                opNot,
                opAny,
                opNone,
              ],
            },
            twofa_scheme: {
              description:
                'Filter by two-factor authentication scheme.\nValue: scheme name, such as `totp`.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal), `*` (any), `!*` (none)\nOnly available when two-factor authentication is enabled in Redmine settings.",
                },
                opNot,
                opAny,
                opNone,
              ],
            },
            login: {
              description:
                'Filter by login.\nValue: text.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value`\nOperators: `=` (equality, default), `~` (contains), `*~` (contains any word), `!~` (does not contain), `!` (not equal), `^` (starts with), `$` (ends with), `*` (any), `!*` (none)\nExamples: `~admin`, `^john`",
                },
                opNot,
                opContains,
                opNotContains,
                opStartsWith,
                opEndsWith,
                opAny,
                opNone,
              ],
            },
            firstname: {
              description:
                'Filter by first name.\nValue: text.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value`\nOperators: `=` (equality, default), `~` (contains), `*~` (contains any word), `!~` (does not contain), `!` (not equal), `^` (starts with), `$` (ends with), `*` (any), `!*` (none)\nExamples: `~John`, `=John`",
                },
                opNot,
                opContains,
                opNotContains,
                opStartsWith,
                opEndsWith,
                opAny,
                opNone,
              ],
            },
            lastname: {
              description:
                'Filter by last name.\nValue: text.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value`\nOperators: `=` (equality, default), `~` (contains), `*~` (contains any word), `!~` (does not contain), `!` (not equal), `^` (starts with), `$` (ends with), `*` (any), `!*` (none)\nExamples: `~Doe`, `=Doe`",
                },
                opNot,
                opContains,
                opNotContains,
                opStartsWith,
                opEndsWith,
                opAny,
                opNone,
              ],
            },
            mail: {
              description:
                'Filter by email address.\nValue: text.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value`\nOperators: `=` (equality, default), `~` (contains), `*~` (contains any word), `!~` (does not contain), `!` (not equal), `^` (starts with), `$` (ends with), `*` (any), `!*` (none)\nExamples: `~example.com`, `$@example.com`",
                },
                opNot,
                opContains,
                opNotContains,
                opStartsWith,
                opEndsWith,
                opAny,
                opNone,
              ],
            },
            created_on: {
              description:
                'Filter by creation date or timestamp.\nValue: date.\nAccepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value` or a standalone operator such as `t`\nOperators: `=` (on a date or timestamp, default), `>=` (on or after), `<=` (on or before), `><` (between, pipe-separated), `>t-` (on or after n days ago), `<t-` (on or before n days ago), `><t-` (from n days ago through today), `t-` (n days ago), `t` (today), `ld` (yesterday), `w` (this week), `lw` (last week), `l2w` (last 2 weeks), `m` (this month), `lm` (last month), `y` (this year), `*` (any), `!*` (none)\nA timestamp lower bound can also match values less than one second before the specified time.\nExamples: `>=2024-01-01`, `>=2024-01-01T08:00:00Z`, `>t-30`, `lm`",
                },
                opGte,
                opLte,
                opBetween,
                opAny,
                opNone,
              ],
            },
            last_login_on: {
              description:
                'Filter by last login date or timestamp.\nValue: date.\nAccepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value` or a standalone operator such as `t`\nOperators: `=` (on a date or timestamp, default), `>=` (on or after), `<=` (on or before), `><` (between, pipe-separated), `>t-` (on or after n days ago), `<t-` (on or before n days ago), `><t-` (from n days ago through today), `t-` (n days ago), `t` (today), `ld` (yesterday), `w` (this week), `lw` (last week), `l2w` (last 2 weeks), `m` (this month), `lm` (last month), `y` (this year), `*` (any), `!*` (none)\nA timestamp lower bound can also match values less than one second before the specified time.\nExamples: `>=2024-01-01`, `>=2024-01-01T08:00:00Z`, `>t-30`, `!*`",
                },
                opGte,
                opLte,
                opBetween,
                opAny,
                opNone,
              ],
            },
            admin: {
              description:
                'Filter by whether the user is an administrator.\nValue: `1` for admin, `0` for non-admin.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value`\nOperators: `=` (default), `!` (not equal)\nValues: `1` (admin), `0` (non-admin)\nExamples: `1`, `!1`",
                },
                opNot,
              ],
            },
            is_member_of_group: {
              description:
                'Filter by group membership.\nValue: group id.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal), `*` (any), `!*` (none)\nExamples: `1|2`, `!3`, `*`",
                },
                opNot,
                opAny,
                opNone,
              ],
            },
          },
          patternProperties: {
            "^cf_\\d+$": {
              description:
                'Custom field by id, such as `cf_12`. Its format decides the operators.\nValue: per the field\'s format.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {gte: value}, {lte: value}, {between: [from, to]}, {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                opRaw,
                opNot,
                opGte,
                opLte,
                opBetween,
                opContains,
                opNotContains,
                opStartsWith,
                opEndsWith,
                opAny,
                opNone,
              ],
            },
          },
          additionalProperties: false,
        },
        sort: {
          type: "string",
          description:
            "Sort order: up to three comma-separated criteria of `field`, `field:asc`, or `field:desc`. The default direction is ascending.\nAvailable fields: `login`, `firstname`, `lastname`, `mail`, `admin`, `created_on`, `updated_on`, `last_login_on`, `passwd_changed_on`, `status`, `auth_source.name`. Sortable custom-field columns use `cf_<id>`. The `twofa_scheme` field is available when two-factor authentication is enabled.\nExample: `login:desc`.",
        },
        pageSize: {
          description: "Items per request. Default 100, the server maximum.",
          type: "integer",
          minimum: 1,
        },
      },
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "list", schema: { ...outUserSummary, $schema: DRAFT } },
  },
  {
    id: "createUser",
    namespace: "users",
    verb: "create",
    title: "Create user",
    description: "Requires an administrator.",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Users#POST",
    method: "POST",
    safety: "write",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        include: {
          type: "array",
          items: { type: "string", enum: ["groups", "auth_source"] },
          description:
            "List of user associations to include in the 201 response.\nUse `groups` for group memberships and `auth_source` for an external authentication source assigned to the user.",
        },
        login: { type: "string" },
        admin: { type: "boolean" },
        password: { type: "string" },
        firstname: { type: "string" },
        lastname: { type: "string" },
        mail: { type: "string" },
        language: { type: "string" },
        auth_source_id: {
          description:
            "External authentication source ID (e.g., LDAP). When set, the user authenticates via the external source and the password field is ignored. Set to null for local authentication.",
          type: ["integer", "null"],
        },
        mail_notification: {
          description:
            "Email notification preference.\nValues: `all` (for any event on all projects), `selected` (for any event on selected projects only), `only_my_events` (only for things the user watches or is involved in), `only_assigned` (only for things assigned to the user), `only_owner` (only for things owned by the user), `only_my_watches` (only for issues the user watches), `none` (no events)\n`only_my_watches` needs Redmine 7.0 or newer.",
          type: "string",
          enum: [
            "all",
            "selected",
            "only_my_events",
            "only_assigned",
            "only_owner",
            "only_my_watches",
            "none",
          ],
        },
        notified_project_ids: {
          description:
            "Project IDs for which to receive email notifications. Only effective when mail_notification is set to `selected`.",
          type: "array",
          items: { type: "integer" },
        },
        must_change_passwd: {
          description: "Force the user to change their password at next login.",
          type: "boolean",
        },
        generate_password: {
          description:
            "Generate a random password automatically. When true, the password field is ignored. Only effective for locally authenticated users (auth_source_id is null).",
          type: "boolean",
        },
        status: {
          description: "User account status: `1` (active), `2` (registered), `3` (locked).",
          type: "integer",
        },
        custom_fields: inCustomFields,
        custom_field_values: inCustomFieldValues,
        send_information: {
          description:
            "Set to true to send an account information email to the user. Not stored; only triggers email delivery.",
          type: "boolean",
        },
        pref: inPref,
      },
      required: ["login", "firstname", "lastname", "mail"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "item", schema: { ...outUser, $schema: DRAFT }, optional: false },
  },
  {
    id: "getUser",
    namespace: "users",
    verb: "get",
    title: "Show user",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Users#GET-2",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        user_id: { type: "integer" },
        include: {
          type: "array",
          items: { type: "string", enum: ["memberships", "groups", "auth_source"] },
          description:
            "List of associated data to include in the response.\nValues: `memberships` (project memberships with roles, limited to projects visible to the current user), `groups` (groups the user belongs to), `auth_source` (authentication source information)",
        },
      },
      required: ["user_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "item", schema: { ...outUser, $schema: DRAFT }, optional: false },
  },
  {
    id: "updateUser",
    namespace: "users",
    verb: "update",
    title: "Update user",
    description: "Requires an administrator.",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Users#PUT",
    method: "PUT",
    safety: "write",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        user_id: { type: "integer" },
        login: { type: "string" },
        admin: { type: "boolean" },
        password: { type: "string" },
        firstname: { type: "string" },
        lastname: { type: "string" },
        mail: { type: "string" },
        language: { type: "string" },
        auth_source_id: {
          description:
            "External authentication source ID (e.g., LDAP). When set, the user authenticates via the external source and the password field is ignored. Set to null for local authentication.",
          type: ["integer", "null"],
        },
        mail_notification: {
          description:
            "Email notification preference.\nValues: `all` (for any event on all projects), `selected` (for any event on selected projects only), `only_my_events` (only for things the user watches or is involved in), `only_assigned` (only for things assigned to the user), `only_owner` (only for things owned by the user), `only_my_watches` (only for issues the user watches), `none` (no events)\n`only_my_watches` needs Redmine 7.0 or newer.",
          type: "string",
          enum: [
            "all",
            "selected",
            "only_my_events",
            "only_assigned",
            "only_owner",
            "only_my_watches",
            "none",
          ],
        },
        notified_project_ids: {
          description:
            "Project IDs for which to receive email notifications. Only effective when mail_notification is set to `selected`.",
          type: "array",
          items: { type: "integer" },
        },
        must_change_passwd: {
          description: "Force the user to change their password at next login.",
          type: "boolean",
        },
        generate_password: {
          description:
            "Generate a random password automatically. When true, the password field is ignored. Only effective for locally authenticated users (auth_source_id is null).",
          type: "boolean",
        },
        status: {
          description: "User account status: `1` (active), `2` (registered), `3` (locked).",
          type: "integer",
        },
        custom_fields: inCustomFields,
        custom_field_values: inCustomFieldValues,
        group_ids: {
          description:
            "IDs of the groups the user should belong to. Requires an administrator. Replaces the user's current group memberships.",
          type: "array",
          items: { type: "integer" },
        },
        send_information: {
          description:
            "Request an account-information email for an active user other than the current user. Account activation can separately trigger a notification. This option is not stored.",
          type: "boolean",
        },
        pref: inPref,
      },
      required: ["user_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "deleteUser",
    namespace: "users",
    verb: "delete",
    title: "Delete user",
    description: "Requires an administrator.",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Users#DELETE",
    method: "DELETE",
    safety: "idempotent",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: { user_id: { type: "integer" } },
      required: ["user_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "getCurrentUser",
    namespace: "users",
    verb: "current",
    title: "Show current user",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Users#GET-2",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        include: {
          type: "array",
          items: { type: "string", enum: ["memberships", "groups", "auth_source"] },
          description:
            "List of associated data to include in the response.\nValues: `memberships` (project memberships with roles, limited to projects visible to the current user), `groups` (groups the user belongs to), `auth_source` (authentication source information)",
        },
      },
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "item", schema: { ...outUser, $schema: DRAFT }, optional: false },
  },
  {
    id: "getTimeEntries",
    namespace: "timeEntries",
    verb: "list",
    title: "List time entries",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_TimeEntries#Listing-time-entries",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        from: {
          type: "string",
          format: "date",
          description:
            "Shortcut for `spent_on` filter. When used with `to`, filters as between (`>=from` and `<=to`). When used alone, filters as `>=from`.\nRedmine ignores this parameter when `query_id` is supplied.\nFormat: `YYYY-MM-DD`",
        },
        to: {
          type: "string",
          format: "date",
          description:
            "Shortcut for `spent_on` filter. When used with `from`, filters as between (`>=from` and `<=to`). When used alone, filters as `<=to`.\nRedmine ignores this parameter when `query_id` is supplied.\nFormat: `YYYY-MM-DD`",
        },
        query_id: {
          type: "integer",
          description:
            "ID of a saved query of this list type. Its filters and sort order apply, and `sort` overrides the order. Next to it, `where` may hold only a `project_id` of one project, which a project's saved query needs, and the client refuses `from` and `to`, which Redmine ignores.",
        },
        where: {
          description:
            'Filters keyed by Redmine filter name. A value or an array means equals any of them. An object with one operator picks another comparison: {not: value or array}, {gte: value}, {lte: value}, {between: [from, to]}, {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value. Every filter also takes {raw: "..."} in Redmine\'s own syntax, such as a relative date. Dates are YYYY-MM-DD.',
          type: "object",
          properties: {
            user_id: {
              description:
                'Filter by user.\nValue: id, `me` for current user.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal), `*` (any), `!*` (none)\nSpecial values: `me` (current user)\nExamples: `1`, `me`, `!*`",
                },
                opNot,
                opAny,
                opNone,
              ],
            },
            project_id: {
              description:
                'Filter by project. One id or identifier also matches subprojects by default; two or more ids do not, and {not: id} excludes only that project. An identifier works only alone.\nValue: id, `mine` for projects where current user is a member, `bookmarks` for bookmarked projects.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal)\nSpecial values: `mine` (projects where current user is a member), `bookmarks` (bookmarked projects)\nExamples: `1|2`, `mine`, `!mine`",
                },
                opNot,
              ],
            },
            spent_on: {
              description:
                'Filter by date spent.\nValue: date.\nAccepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value`\nOperators: `=` (on date), `>=`, `<=`, `><` (between, pipe-separated), `>t-` (on or after n days ago), `<t-` (on or before n days ago), `><t-` (from n days ago through today), `t-` (n days ago), `t` (today), `ld` (yesterday), `w` (this week), `lw` (last week), `l2w` (last 2 weeks), `m` (this month), `lm` (last month), `y` (this year), `*` (any), `!*` (none)\nExamples: `=2024-01-01`, `>=2024-01-01`, `><2024-01-01|2024-12-31`, `>t-7`, `t`, `lw`",
                },
                opGte,
                opLte,
                opBetween,
                opAny,
                opNone,
              ],
            },
            subproject_id: {
              description:
                'Filter by subproject. Needs one project_id.\nValue: id.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal), `*` (any), `!*` (selected project only)\nExamples: `1|2`, `*`, `!*`\nAvailable only when `project_id` selects a project with subprojects.",
                },
                opNot,
                opAny,
                opNone,
              ],
            },
            issue_id: {
              description:
                'Filter by issue.\nValue: id, {contains: id} for the issue and its subtasks.\nAccepts a value, an array meaning any of them, or one of {contains: id}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]ID`\nOperators: `=` (default, one exact issue ID), `~` (the issue and all its descendants), `*` (any issue), `!*` (no issue).\nExamples: `1`, `~1`, `*`, `!*`.",
                },
                opContainsId,
                opAny,
                opNone,
              ],
            },
            "issue.tracker_id": {
              description:
                "Filter by issue's tracker.\nValue: id.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {raw: \"...\"} in Redmine's own syntax, such as a relative date.",
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal)\nExamples: `1|2`, `!3`",
                },
                opNot,
              ],
            },
            "issue.status_id": {
              description:
                "Filter by issue's status.\nValue: id.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {raw: \"...\"} in Redmine's own syntax, such as a relative date.",
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal)\nExamples: `1|2`, `!3`",
                },
                opNot,
              ],
            },
            "issue.fixed_version_id": {
              description:
                "Filter by issue's target version.\nValue: id.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {raw: \"...\"} in Redmine's own syntax, such as a relative date.",
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal)\nExamples: `1|2`, `!3`",
                },
                opNot,
              ],
            },
            "issue.parent_id": {
              description:
                "Filter by issue's parent.\nValue: id, {contains: id} for a parent at any depth.\nAccepts a value, an array meaning any of them, or one of {contains: id}, {any: true} for any value set, {none: true} for no value, {raw: \"...\"} in Redmine's own syntax, such as a relative date.",
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[,value2,...]`\nOperators: `=` (immediate parent), `~` (ancestor at any depth, not the issue itself), `*` (any), `!*` (none)\nExamples: `1`, `1,2`, `~1`, `*`, `!*`",
                },
                opContainsId,
                opAny,
                opNone,
              ],
            },
            "issue.category_id": {
              description:
                "Filter by the issue's category. Needs one project_id.\nValue: id.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: \"...\"} in Redmine's own syntax, such as a relative date.",
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal), `*` (any), `!*` (none)\nExamples: `1|2`, `!*`\nAvailable only when `project_id` selects a project.",
                },
                opNot,
                opAny,
                opNone,
              ],
            },
            "issue.subject": {
              description:
                'Filter by issue\'s subject.\nValue: text.\nAccepts a value, an array meaning any of them, or one of {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value`\nFor exact matching, omit the operator and separate multiple values with pipes (`|`). Redmine treats a leading `=` as text.\nOperators: `~` (contains), `*~` (contains any word), `!~` (does not contain), `^` (starts with), `$` (ends with), `*` (any), `!*` (none)\nExamples: `~keyword`, `^prefix`, `$suffix`",
                },
                opContains,
                opNotContains,
                opStartsWith,
                opEndsWith,
                opAny,
                opNone,
              ],
            },
            "user.group": {
              description:
                "Filter by user's group.\nValue: group id.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: \"...\"} in Redmine's own syntax, such as a relative date.",
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal), `*` (any), `!*` (none)\nExamples: `1|2`, `*`",
                },
                opNot,
                opAny,
                opNone,
              ],
            },
            "user.role": {
              description:
                "Filter by the user's role in the time entry's project.\nValue: role id.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: \"...\"} in Redmine's own syntax, such as a relative date.",
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (any listed role, default), `!` (none of the listed roles), `*` (project member), `!*` (no project membership)\nExamples: `1|2`, `*`",
                },
                opNot,
                opAny,
                opNone,
              ],
            },
            author_id: {
              description:
                'Filter by author.\nValue: id, `me` for current user.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal), `*` (any), `!*` (none)\nSpecial values: `me` (current user)\nExamples: `1`, `me`, `!*`",
                },
                opNot,
                opAny,
                opNone,
              ],
            },
            activity_id: {
              description:
                'Filter by activity. A system-wide activity ID also matches its project-specific overrides. The `!` operator excludes both.\nValue: id.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal)\nExamples: `1|2`, `!3`",
                },
                opNot,
              ],
            },
            "project.status": {
              description:
                'Filter by project status. Ignored next to one `project_id` without subprojects.\nValue: `1` for active, `5` for closed.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal)\nValues: `1` (active), `5` (closed)\nExamples: `1`, `!5`",
                },
                opNot,
              ],
            },
            comments: {
              description:
                'Filter by comments.\nValue: text.\nAccepts a value, an array meaning any of them, or one of {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value`\nFor exact matching, omit the operator and separate multiple values with pipes (`|`). Redmine treats a leading `=` as text.\nOperators: `~` (contains), `*~` (contains any word), `!~` (does not contain), `^` (starts with), `$` (ends with), `*` (any), `!*` (none)\nExamples: `~keyword`, `^prefix`",
                },
                opContains,
                opNotContains,
                opStartsWith,
                opEndsWith,
                opAny,
                opNone,
              ],
            },
            hours: {
              description:
                'Filter by hours.\nValue: number.\nAccepts a value, an array meaning any of them, or one of {gte: value}, {lte: value}, {between: [from, to]}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                {
                  ...opRaw,
                  description:
                    "Format: `[operator]value`\nOperators: `=` (default), `>=`, `<=`, `><` (between, pipe-separated), `*` (any), `!*` (none)\nValues can be decimal hours (`1.5`), hours and minutes (`1:30` or `1h30`), or minutes (`90m`).\nExamples: `=1:30`, `>=4`, `><1|8`",
                },
                opGte,
                opLte,
                opBetween,
                opAny,
                opNone,
              ],
            },
          },
          patternProperties: {
            "^cf_\\d+$": {
              description:
                'Custom field by id, such as `cf_12`. Its format decides the operators.\nValue: per the field\'s format.\nAccepts a value, an array meaning any of them, or one of {not: value or array}, {gte: value}, {lte: value}, {between: [from, to]}, {contains: "text"}, {not_contains: "text"}, {starts_with: "text"}, {ends_with: "text"}, {any: true} for any value set, {none: true} for no value, {raw: "..."} in Redmine\'s own syntax, such as a relative date.',
              anyOf: [
                scalar,
                scalars,
                opRaw,
                opNot,
                opGte,
                opLte,
                opBetween,
                opContains,
                opNotContains,
                opStartsWith,
                opEndsWith,
                opAny,
                opNone,
              ],
            },
          },
          additionalProperties: false,
        },
        sort: {
          type: "string",
          description:
            "Sort order: up to three comma-separated criteria of `field`, `field:asc`, or `field:desc`. The default direction is ascending.\nExamples: `spent_on:desc`, `hours:desc,spent_on`",
        },
        pageSize: {
          description: "Items per request. Default 100, the server maximum.",
          type: "integer",
          minimum: 1,
        },
      },
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "list", schema: { ...outTimeEntry, $schema: DRAFT } },
  },
  {
    id: "createTimeEntry",
    namespace: "timeEntries",
    verb: "create",
    title: "Create time entry",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_TimeEntries#Creating-a-time-entry",
    method: "POST",
    safety: "write",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        issue_id: { type: "integer" },
        project_id: { type: "integer" },
        spent_on: { type: "string", format: "date" },
        hours: {
          description:
            "Duration as decimal hours or a string such as `1:30`, `1h30` or `90m`. Responses return numeric hours.",
          anyOf: [{ type: "number" }, { type: "string" }],
        },
        activity_id: { type: "integer" },
        comments: { type: ["string", "null"] },
        user_id: { type: "integer" },
        custom_fields: inCustomFields,
        custom_field_values: inCustomFieldValues,
      },
      required: ["hours"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "item", schema: { ...outTimeEntry, $schema: DRAFT }, optional: false },
  },
  {
    id: "getTimeEntry",
    namespace: "timeEntries",
    verb: "get",
    title: "Show time entry",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_TimeEntries#Showing-a-time-entry",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: { time_entry_id: { type: "integer" } },
      required: ["time_entry_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "item", schema: { ...outTimeEntry, $schema: DRAFT }, optional: false },
  },
  {
    id: "updateTimeEntry",
    namespace: "timeEntries",
    verb: "update",
    title: "Update time entry",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_TimeEntries#Updating-a-time-entry",
    method: "PUT",
    safety: "write",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        time_entry_id: { type: "integer" },
        issue_id: {
          description:
            "Set to null to detach the entry from its issue, if the installation does not require an issue for time entries.",
          type: ["integer", "null"],
        },
        project_id: {
          description:
            "Moving a time entry requires the Log spent time permission in the destination project. Redmine returns 422 if the current user can edit the entry but lacks this permission in the destination.",
          type: "integer",
        },
        spent_on: { type: "string", format: "date" },
        hours: {
          description:
            "Duration as decimal hours or a string such as `1:30`, `1h30` or `90m`. Responses return numeric hours.",
          anyOf: [{ type: "number" }, { type: "string" }],
        },
        activity_id: { type: "integer" },
        comments: { type: ["string", "null"] },
        user_id: { type: "integer" },
        custom_fields: inCustomFields,
        custom_field_values: inCustomFieldValues,
      },
      required: ["time_entry_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "deleteTimeEntry",
    namespace: "timeEntries",
    verb: "delete",
    title: "Delete time entry",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_TimeEntries#Deleting-a-time-entry",
    method: "DELETE",
    safety: "idempotent",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: { time_entry_id: { type: "integer" } },
      required: ["time_entry_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "getNewsList",
    namespace: "news",
    verb: "list",
    title: "List news",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_News#Listing-news",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        project_id: {
          anyOf: [{ type: "integer" }, { type: "string" }],
          description: "Project ID or identifier limiting news to that project.",
        },
        pageSize: {
          description: "Items per request. Default 100, the server maximum.",
          type: "integer",
          minimum: 1,
        },
      },
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "list", schema: { ...outNewsSummary, $schema: DRAFT } },
  },
  {
    id: "getNews",
    namespace: "news",
    verb: "get",
    title: "Show news",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_News#Showing-a-news-item",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        news_id: { type: "integer" },
        include: {
          type: "array",
          items: { type: "string", enum: ["attachments", "comments"] },
          description:
            "List of associated data to include in the response.\nValues: `attachments` (file attachments), `comments` (comments/replies on the news item)",
        },
      },
      required: ["news_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "item", schema: { ...outNews, $schema: DRAFT }, optional: false },
  },
  {
    id: "updateNews",
    namespace: "news",
    verb: "update",
    title: "Update news",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_News#Updating-a-news-item",
    method: "PUT",
    safety: "write",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        news_id: { type: "integer" },
        title: { type: "string" },
        summary: { type: ["string", "null"] },
        description: { type: "string" },
        uploads: inUploads,
      },
      required: ["news_id"],
      additionalProperties: false,
    },
    inlineUploads: "uploads",
    output: { kind: "empty" },
  },
  {
    id: "deleteNews",
    namespace: "news",
    verb: "delete",
    title: "Delete news",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_News#Deleting-a-news-item",
    method: "DELETE",
    safety: "idempotent",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: { news_id: { type: "integer" } },
      required: ["news_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "getNewsListByProject",
    namespace: "news",
    verb: "listByProject",
    title: "List news by project",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_News#Listing-news",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        project_id: { anyOf: [{ type: "integer" }, { type: "string" }] },
        pageSize: {
          description: "Items per request. Default 100, the server maximum.",
          type: "integer",
          minimum: 1,
        },
      },
      required: ["project_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "list", schema: { ...outNewsSummary, $schema: DRAFT } },
  },
  {
    id: "createNews",
    namespace: "news",
    verb: "create",
    title: "Create news",
    description:
      "The same operation is available at `POST /news.json` with `project_id` in the query string.",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_News#Creating-a-news-item",
    method: "POST",
    safety: "write",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        project_id: { anyOf: [{ type: "integer" }, { type: "string" }] },
        title: { type: "string" },
        summary: { type: ["string", "null"] },
        description: { type: "string" },
        uploads: inUploads,
      },
      required: ["project_id", "title", "description"],
      additionalProperties: false,
    },
    inlineUploads: "uploads",
    output: { kind: "empty" },
  },
  {
    id: "getIssueRelations",
    namespace: "relations",
    verb: "list",
    title: "List issue relations",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_IssueRelations#GET",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: { issue_id: { type: "integer" } },
      required: ["issue_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "list", schema: { ...outIssueRelation, $schema: DRAFT } },
  },
  {
    id: "createIssueRelation",
    namespace: "relations",
    verb: "create",
    title: "Create issue relation",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_IssueRelations#POST",
    method: "POST",
    safety: "write",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        issue_id: { type: "integer" },
        issue_to_id: {
          description:
            "One target issue ID, comma-separated IDs, or an array of IDs. Redmine creates relations in the supplied order. On success, the response contains the last relation created. If creating a later relation fails, previously created relations can remain.",
          anyOf: [
            { type: "integer" },
            { type: "string" },
            { type: "array", items: { anyOf: [{ type: "integer" }, { type: "string" }] } },
          ],
        },
        relation_type: {
          description:
            "Type of relation from this issue to the target issue.\nValues: `relates` (related to), `duplicates` (this duplicates target), `duplicated` (this is duplicated by target), `blocks` (this blocks target), `blocked` (this is blocked by target), `precedes` (this must finish before target starts), `follows` (this must start after target finishes), `copied_to` (this was copied to target), `copied_from` (this was copied from target)",
          type: "string",
          enum: [
            "relates",
            "duplicates",
            "duplicated",
            "blocks",
            "blocked",
            "precedes",
            "follows",
            "copied_to",
            "copied_from",
          ],
        },
        delay: {
          description:
            "Number of days of delay for `precedes`/`follows` relations. Ignored for other relation types.",
          type: ["integer", "null"],
        },
      },
      required: ["issue_id", "issue_to_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "item", schema: { ...outIssueRelation, $schema: DRAFT }, optional: false },
  },
  {
    id: "getIssueRelation",
    namespace: "relations",
    verb: "get",
    title: "Show issue relation",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_IssueRelations#GET-2",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: { issue_relation_id: { type: "integer" } },
      required: ["issue_relation_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "item", schema: { ...outIssueRelation, $schema: DRAFT }, optional: false },
  },
  {
    id: "deleteIssueRelation",
    namespace: "relations",
    verb: "delete",
    title: "Delete issue relation",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_IssueRelations#DELETE",
    method: "DELETE",
    safety: "idempotent",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: { issue_relation_id: { type: "integer" } },
      required: ["issue_relation_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "getVersionsByProject",
    namespace: "versions",
    verb: "list",
    title: "List versions by project",
    description:
      "The same collection is available at `/projects/{project_id}/roadmap?format=json`. The roadmap route does not accept a `.json` suffix.",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Versions#GET",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: { project_id: { anyOf: [{ type: "integer" }, { type: "string" }] } },
      required: ["project_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "list", schema: { ...outVersionSummary, $schema: DRAFT } },
  },
  {
    id: "createVersion",
    namespace: "versions",
    verb: "create",
    title: "Create version",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Versions#POST",
    method: "POST",
    safety: "write",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        project_id: { anyOf: [{ type: "integer" }, { type: "string" }] },
        name: { type: "string" },
        status: { type: "string", enum: ["open", "locked", "closed"] },
        sharing: {
          description:
            "Version sharing scope.\nValues: `none` (not shared), `descendants` (with subprojects), `hierarchy` (with ancestors and descendants), `tree` (with entire project tree), `system` (with all projects)\n`system` requires an administrator. `hierarchy` and `tree` require permission to manage versions in the root project.",
          type: "string",
          enum: ["none", "descendants", "hierarchy", "tree", "system"],
        },
        due_date: { type: ["string", "null"], format: "date" },
        description: { type: ["string", "null"] },
        wiki_page_title: {
          description: "Title of a wiki page to associate with this version. Set to null to clear.",
          type: ["string", "null"],
        },
        default_project_version: {
          description:
            "Set to true to make this the default target version for new issues in the project.",
          type: "boolean",
        },
        custom_fields: inCustomFields,
        custom_field_values: inCustomFieldValues,
      },
      required: ["project_id", "name"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "item", schema: { ...outVersion, $schema: DRAFT }, optional: false },
  },
  {
    id: "getVersion",
    namespace: "versions",
    verb: "get",
    title: "Show version",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Versions#GET-2",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: { version_id: { type: "integer" } },
      required: ["version_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "item", schema: { ...outVersion, $schema: DRAFT }, optional: false },
  },
  {
    id: "updateVersion",
    namespace: "versions",
    verb: "update",
    title: "Update version",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Versions#PUT",
    method: "PUT",
    safety: "write",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        version_id: { type: "integer" },
        name: { type: "string" },
        status: { type: "string", enum: ["open", "locked", "closed"] },
        sharing: {
          description:
            "Version sharing scope.\nValues: `none` (not shared), `descendants` (with subprojects), `hierarchy` (with ancestors and descendants), `tree` (with entire project tree), `system` (with all projects)\n`system` requires an administrator. `hierarchy` and `tree` require permission to manage versions in the root project.",
          type: "string",
          enum: ["none", "descendants", "hierarchy", "tree", "system"],
        },
        due_date: { type: ["string", "null"], format: "date" },
        description: { type: ["string", "null"] },
        wiki_page_title: {
          description: "Title of a wiki page to associate with this version. Set to null to clear.",
          type: ["string", "null"],
        },
        default_project_version: {
          description:
            "Set to true to make this the default target version for new issues in the project.",
          type: "boolean",
        },
        custom_fields: inCustomFields,
        custom_field_values: inCustomFieldValues,
      },
      required: ["version_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "deleteVersion",
    namespace: "versions",
    verb: "delete",
    title: "Delete version",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Versions#DELETE",
    method: "DELETE",
    safety: "idempotent",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: { version_id: { type: "integer" } },
      required: ["version_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "getWikiPages",
    namespace: "wiki",
    verb: "list",
    title: "List wiki pages",
    description: "",
    docsUrl:
      "https://www.redmine.org/projects/redmine/wiki/Rest_WikiPages#Getting-the-pages-list-of-a-wiki",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: { project_id: { anyOf: [{ type: "integer" }, { type: "string" }] } },
      required: ["project_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "list", schema: { ...outWikiPageSummary, $schema: DRAFT } },
  },
  {
    id: "getWikiPage",
    namespace: "wiki",
    verb: "get",
    title: "Show wiki page",
    description:
      "For a title renamed or moved to another wiki with a redirect, Redmine answers 302 to the page's current address. This call does not follow the redirect: it fails with `moved`, and its `page` holds the `project_id` and `wiki_page_title` to call again with.",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_WikiPages#Getting-a-wiki-page",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        project_id: { anyOf: [{ type: "integer" }, { type: "string" }] },
        wiki_page_title: { type: "string" },
        include: {
          type: "array",
          items: { type: "string", enum: ["attachments"] },
          description:
            "List of associated data to include in the response.\nValues: `attachments` (file attachments)",
        },
        version: {
          type: "integer",
          description:
            "Historical content version. Supply `version` again when following a redirect, or use the versioned page path to retain the version in the redirect URL.",
        },
      },
      required: ["project_id", "wiki_page_title"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "item", schema: { ...outWikiPage, $schema: DRAFT }, optional: false },
  },
  {
    id: "updateWikiPage",
    namespace: "wiki",
    verb: "update",
    title: "Create or update wiki page",
    description:
      "When the requested title refers to a redirect, Redmine updates the destination page directly and returns 204 on success.",
    docsUrl:
      "https://www.redmine.org/projects/redmine/wiki/Rest_WikiPages#Creating-or-updating-a-wiki-page",
    method: "PUT",
    safety: "write",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        project_id: { anyOf: [{ type: "integer" }, { type: "string" }] },
        wiki_page_title: { type: "string" },
        include: {
          type: "array",
          items: { type: "string", enum: ["attachments"] },
          description:
            "Use `attachments` to include attached files in the 201 response when creating a wiki page.",
        },
        text: { type: "string" },
        comments: { type: "string" },
        version: {
          description:
            "Content version for optimistic locking. When `text` changes, a supplied version that differs from the current content version causes a 409 Conflict response. Unchanged text does not cause a version conflict.",
          type: "integer",
        },
        parent_title: {
          description:
            "Title of the parent wiki page. Send an empty string to remove the parent, or omit this field to keep the current parent. Changing the parent of an existing page requires the `rename_wiki_pages` permission.",
          type: "string",
        },
        title: {
          description:
            "New title for the page (rename). Requires the rename_wiki_pages permission.",
          type: "string",
        },
        redirect_existing_links: {
          description:
            'When a page is renamed using `title`, this parameter controls whether the old title redirects to the new one. Only the string `"0"` disables the redirect; all other values, including the boolean `false`, leave it enabled.',
          type: "string",
          enum: ["0", "1"],
        },
        is_start_page: {
          description:
            "Set to `true` to make this page the wiki start page. When renaming the current start page, Redmine updates the configured start-page title if this parameter is omitted. Setting it to `false` preserves the previous title. Requires the `manage_wiki` permission.",
          type: "boolean",
        },
        deleted_attachment_ids: {
          description:
            "IDs of existing attachments to remove from this wiki page. Redmine ignores this field if the current user lacks the Delete attachments permission for the wiki.",
          type: "array",
          items: { type: "integer" },
        },
        uploads: inUploads,
      },
      required: ["project_id", "wiki_page_title", "text"],
      additionalProperties: false,
    },
    inlineUploads: "uploads",
    output: { kind: "item", schema: { ...outWikiPage, $schema: DRAFT }, optional: true },
  },
  {
    id: "deleteWikiPage",
    namespace: "wiki",
    verb: "delete",
    title: "Delete wiki page",
    description:
      "For a title renamed or moved to another wiki with a redirect, Redmine answers 302 and deletes nothing. This call does not follow the redirect: it fails with `moved`, and its `page` holds the page's current `project_id` and `wiki_page_title`. The client never repeats the delete there, so delete by those if that is the page you mean.",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_WikiPages#Deleting-a-wiki-page",
    method: "DELETE",
    safety: "idempotent",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        project_id: { anyOf: [{ type: "integer" }, { type: "string" }] },
        wiki_page_title: { type: "string" },
      },
      required: ["project_id", "wiki_page_title"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "getWikiPageByVersion",
    namespace: "wiki",
    verb: "getVersion",
    title: "Show wiki page by specific version",
    description:
      "Returns the requested content version. For a title renamed or moved to another wiki with a redirect, Redmine answers 302 to the page's current address. This call does not follow the redirect: it fails with `moved`, and its `page` holds the `project_id` and `wiki_page_title` to call again with.",
    docsUrl:
      "https://www.redmine.org/projects/redmine/wiki/Rest_WikiPages#Getting-an-old-version-of-a-wiki-page",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        project_id: { anyOf: [{ type: "integer" }, { type: "string" }] },
        wiki_page_title: { type: "string" },
        version_id: { type: "integer" },
        include: {
          type: "array",
          items: { type: "string", enum: ["attachments"] },
          description:
            "List of associated data to include in the response.\nValues: `attachments` (file attachments)",
        },
      },
      required: ["project_id", "wiki_page_title", "version_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "item", schema: { ...outWikiPage, $schema: DRAFT }, optional: false },
  },
  {
    id: "getQueries",
    namespace: "queries",
    verb: "list",
    title: "List queries",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Queries#GET",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        type: {
          type: "string",
          enum: ["IssueQuery", "TimeEntryQuery", "ProjectQuery", "UserQuery", "ProjectAdminQuery"],
          description:
            "Saved-query type to list. Defaults to `IssueQuery`. Results are limited by query visibility and administrator permissions.",
        },
        pageSize: {
          description: "Items per request. Default 100, the server maximum.",
          type: "integer",
          minimum: 1,
        },
      },
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "list", schema: { ...outQuery, $schema: DRAFT } },
  },
  {
    id: "getAttachment",
    namespace: "attachments",
    verb: "get",
    title: "Show attachment",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Attachments#GET",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: { attachment_id: { type: "integer" } },
      required: ["attachment_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "item", schema: { ...outAttachment, $schema: DRAFT }, optional: false },
  },
  {
    id: "updateAttachment",
    namespace: "attachments",
    verb: "update",
    title: "Update attachment",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Attachments#PATCH",
    method: "PATCH",
    safety: "write",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        attachment_id: { type: "integer" },
        filename: { type: "string" },
        content_type: { type: "string" },
        description: { type: "string" },
      },
      required: ["attachment_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "deleteAttachment",
    namespace: "attachments",
    verb: "delete",
    title: "Delete attachment",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Attachments#DELETE",
    method: "DELETE",
    safety: "idempotent",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: { attachment_id: { type: "integer" } },
      required: ["attachment_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "getIssueStatuses",
    namespace: "issueStatuses",
    verb: "list",
    title: "List issue statuses",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_IssueStatuses#GET",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: { $schema: DRAFT, type: "object", properties: {}, additionalProperties: false },
    inlineUploads: null,
    output: { kind: "list", schema: { ...outIssueStatus, $schema: DRAFT } },
  },
  {
    id: "getTrackers",
    namespace: "trackers",
    verb: "list",
    title: "List trackers",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Trackers#GET",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: { $schema: DRAFT, type: "object", properties: {}, additionalProperties: false },
    inlineUploads: null,
    output: { kind: "list", schema: { ...outTracker, $schema: DRAFT } },
  },
  {
    id: "getIssueCategories",
    namespace: "issueCategories",
    verb: "list",
    title: "List issue categories",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_IssueCategories#GET",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: { project_id: { anyOf: [{ type: "integer" }, { type: "string" }] } },
      required: ["project_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "list", schema: { ...outIssueCategory, $schema: DRAFT } },
  },
  {
    id: "createIssueCategory",
    namespace: "issueCategories",
    verb: "create",
    title: "Create issue category",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_IssueCategories#POST",
    method: "POST",
    safety: "write",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        project_id: { anyOf: [{ type: "integer" }, { type: "string" }] },
        name: { type: "string" },
        assigned_to_id: { type: "integer" },
      },
      required: ["project_id", "name"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "item", schema: { ...outIssueCategory, $schema: DRAFT }, optional: false },
  },
  {
    id: "getIssuePriorities",
    namespace: "enumerations",
    verb: "listIssuePriorities",
    title: "List issue priorities",
    description: "The same collection is available at `GET /enumerations.json?type=IssuePriority`.",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Enumerations#GET",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: { $schema: DRAFT, type: "object", properties: {}, additionalProperties: false },
    inlineUploads: null,
    output: { kind: "list", schema: { ...outIssuePriority, $schema: DRAFT } },
  },
  {
    id: "getTimeEntryActivities",
    namespace: "enumerations",
    verb: "listTimeEntryActivities",
    title: "List time entry activities",
    description:
      "The same collection is available at `GET /enumerations.json?type=TimeEntryActivity`.",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Enumerations#GET-2",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: { $schema: DRAFT, type: "object", properties: {}, additionalProperties: false },
    inlineUploads: null,
    output: { kind: "list", schema: { ...outTimeEntryActivity, $schema: DRAFT } },
  },
  {
    id: "getDocumentCategories",
    namespace: "enumerations",
    verb: "listDocumentCategories",
    title: "List document categories",
    description:
      "The same collection is available at `GET /enumerations.json?type=DocumentCategory`.",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Enumerations#GET-3",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: { $schema: DRAFT, type: "object", properties: {}, additionalProperties: false },
    inlineUploads: null,
    output: { kind: "list", schema: { ...outDocumentCategory, $schema: DRAFT } },
  },
  {
    id: "getIssueCategory",
    namespace: "issueCategories",
    verb: "get",
    title: "Show issue category",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_IssueCategories#GET-2",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: { issue_category_id: { type: "integer" } },
      required: ["issue_category_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "item", schema: { ...outIssueCategory, $schema: DRAFT }, optional: false },
  },
  {
    id: "updateIssueCategory",
    namespace: "issueCategories",
    verb: "update",
    title: "Update issue category",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_IssueCategories#PUT",
    method: "PUT",
    safety: "write",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        issue_category_id: { type: "integer" },
        name: { type: "string" },
        assigned_to_id: { type: "integer" },
      },
      required: ["issue_category_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "deleteIssueCategory",
    namespace: "issueCategories",
    verb: "delete",
    title: "Delete issue category",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_IssueCategories#DELETE",
    method: "DELETE",
    safety: "idempotent",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        issue_category_id: { type: "integer" },
        reassign_to_id: {
          type: "integer",
          description:
            "ID of another issue category to reassign issues to before deleting this category.\nIf the category has associated issues and this parameter is not provided, the issues will have their category unset.",
        },
      },
      required: ["issue_category_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "getRoles",
    namespace: "roles",
    verb: "list",
    title: "List roles",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Roles#GET",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: { $schema: DRAFT, type: "object", properties: {}, additionalProperties: false },
    inlineUploads: null,
    output: { kind: "list", schema: { ...outIdName, $schema: DRAFT } },
  },
  {
    id: "getRole",
    namespace: "roles",
    verb: "get",
    title: "Show role",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Roles#GET-2",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: { role_id: { type: "integer" } },
      required: ["role_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "item", schema: { ...outRole, $schema: DRAFT }, optional: false },
  },
  {
    id: "getGroups",
    namespace: "groups",
    verb: "list",
    title: "List groups",
    description: "Requires an administrator.",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Groups#GET",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        builtin: {
          type: "string",
          enum: ["1"],
          description:
            'Include built-in groups (e.g., "Anonymous", "Non member") in the response.\nSet to `1` to include built-in groups. Without this parameter, only user-created groups are returned.',
        },
      },
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "list", schema: { ...outGroupSummary, $schema: DRAFT } },
  },
  {
    id: "createGroup",
    namespace: "groups",
    verb: "create",
    title: "Create group",
    description: "Requires an administrator.",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Groups#POST",
    method: "POST",
    safety: "write",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        include: {
          type: "array",
          items: { type: "string", enum: ["users", "memberships"] },
          description:
            "List of associated data to include in the response.\nUse `users` to include group members and `memberships` to include project memberships with roles. Redmine includes memberships only for projects the current user can view.",
        },
        name: { type: "string" },
        user_ids: {
          description: "User IDs to add as members of this group.",
          type: "array",
          items: { type: "integer" },
        },
        twofa_required: {
          description: "Require two-factor authentication for all members of this group.",
          type: "boolean",
        },
        custom_fields: inCustomFields,
        custom_field_values: inCustomFieldValues,
      },
      required: ["name"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "item", schema: { ...outGroup, $schema: DRAFT }, optional: false },
  },
  {
    id: "getGroup",
    namespace: "groups",
    verb: "get",
    title: "Show group",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Groups#GET-2",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        group_id: { type: "integer" },
        include: {
          type: "array",
          items: { type: "string", enum: ["users", "memberships"] },
          description:
            "List of associated data to include in the response.\nUse `users` to include group members and `memberships` to include project memberships with roles. Redmine includes memberships only for projects the current user can view.",
        },
      },
      required: ["group_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "item", schema: { ...outGroup, $schema: DRAFT }, optional: false },
  },
  {
    id: "updateGroup",
    namespace: "groups",
    verb: "update",
    title: "Update group",
    description: "Requires an administrator.",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Groups#PUT",
    method: "PUT",
    safety: "write",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        group_id: { type: "integer" },
        name: { type: "string" },
        user_ids: { type: "array", items: { type: "integer" } },
        twofa_required: { type: "boolean" },
        custom_fields: inCustomFields,
        custom_field_values: inCustomFieldValues,
      },
      required: ["group_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "deleteGroup",
    namespace: "groups",
    verb: "delete",
    title: "Delete group",
    description: "Requires an administrator.",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Groups#DELETE",
    method: "DELETE",
    safety: "idempotent",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: { group_id: { type: "integer" } },
      required: ["group_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "addUserToGroup",
    namespace: "groups",
    verb: "addUser",
    title: "Add user to group",
    description: "Requires an administrator.",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Groups#POST-2",
    method: "POST",
    safety: "write",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        group_id: { type: "integer" },
        user_id: { type: "integer" },
        user_ids: { type: "array", items: { type: "integer" } },
      },
      required: ["group_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "removeUsersFromGroup",
    namespace: "groups",
    verb: "removeUsers",
    title: "Remove users from group",
    description: "Requires an administrator.",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Groups",
    method: "DELETE",
    safety: "idempotent",
    since: "7.0",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        group_id: { type: "integer" },
        user_ids: { type: "array", items: { type: "integer" } },
      },
      required: ["group_id", "user_ids"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "removeUserFromGroup",
    namespace: "groups",
    verb: "removeUser",
    title: "Remove user from group",
    description: "Requires an administrator.",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Groups#DELETE-2",
    method: "DELETE",
    safety: "idempotent",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: { group_id: { type: "integer" }, user_id: { type: "integer" } },
      required: ["group_id", "user_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "getCustomFields",
    namespace: "customFields",
    verb: "list",
    title: "List custom fields",
    description: "Requires an administrator.",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_CustomFields#GET",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: { $schema: DRAFT, type: "object", properties: {}, additionalProperties: false },
    inlineUploads: null,
    output: { kind: "list", schema: { ...outCustomField, $schema: DRAFT } },
  },
  {
    id: "getSearch",
    namespace: "search",
    verb: "list",
    title: "Search",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Search#GET",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        q: {
          type: "string",
          description:
            "Search query split into at most five unique tokens; quoted phrases form one token. Non-Han tokens need at least two characters, while a Han character can be a token. If the query is omitted or has no usable tokens, the result is empty and `total_count` is 0, where Redmine sends `null`. By default, all tokens must match; use `all_words` to allow any token to match.",
        },
        scope: {
          type: "string",
          enum: ["all", "my_projects", "bookmarks", "subprojects"],
          description:
            "Search scope.\nValues: `all` (all projects), `my_projects` (projects where current user is a member), `bookmarks` (bookmarked projects), `subprojects` (include subprojects, only effective for project-scoped search)",
        },
        all_words: {
          type: "string",
          description:
            "Require all words to match. Default is `true` (all words must match).\nSet to empty string to disable (any word matches). Any non-empty value enables this option.",
        },
        titles_only: {
          type: "string",
          description:
            "Search titles only. Default is `false`.\nAny non-empty value enables this option.",
        },
        issues: {
          type: "integer",
          enum: [1],
          description:
            "Include issues in search results. Any non-empty value enables this search type.\nIf no search type parameters are specified, all types are searched.",
        },
        news: {
          type: "integer",
          enum: [1],
          description:
            "Include news in search results. Any non-empty value enables this search type.\nIf no search type parameters are specified, all types are searched.",
        },
        wiki_pages: {
          type: "integer",
          enum: [1],
          description:
            "Include wiki pages in search results. Any non-empty value enables this search type.\nIf no search type parameters are specified, all types are searched.",
        },
        projects: {
          type: "integer",
          enum: [1],
          description:
            "Include matching projects when the effective scope covers multiple projects or is global. Any non-empty value enables project results. If no search types are specified, all available types are searched.",
        },
        documents: {
          type: "integer",
          enum: [1],
          description:
            "Include documents in search results. Any non-empty value enables this search type.\nIf no search type parameters are specified, all types are searched.",
        },
        changesets: {
          type: "integer",
          enum: [1],
          description:
            "Include changesets in search results. Any non-empty value enables this search type.\nIf no search type parameters are specified, all types are searched.",
        },
        messages: {
          type: "integer",
          enum: [1],
          description:
            "Include forum messages in search results. Any non-empty value enables this search type.\nIf no search type parameters are specified, all types are searched.",
        },
        open_issues: {
          type: "string",
          description:
            "Only return open issues. Default is `false`.\nAny non-empty value enables this option.",
        },
        attachments: {
          type: "string",
          enum: ["0", "1", "only"],
          description:
            "Search attachment metadata (filenames and descriptions) associated with searchable records; file contents are not searched. `0` (default) searches record fields only, `1` searches record fields and attachment metadata, and `only` searches attachment metadata only. If `titles_only` is enabled, attachment metadata is searched only when this parameter is `only`.",
        },
        pageSize: {
          description: "Items per request. Default 100, the server maximum.",
          type: "integer",
          minimum: 1,
        },
      },
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "list", schema: { ...outSearch, $schema: DRAFT } },
  },
  {
    id: "getSearchByProject",
    namespace: "search",
    verb: "listByProject",
    title: "Search within project",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Search#GET",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        project_id: { anyOf: [{ type: "integer" }, { type: "string" }] },
        q: {
          type: "string",
          description:
            "Search query split into at most five unique tokens; quoted phrases form one token. Non-Han tokens need at least two characters, while a Han character can be a token. If the query is omitted or has no usable tokens, the result is empty and `total_count` is 0, where Redmine sends `null`. By default, all tokens must match; use `all_words` to allow any token to match.",
        },
        scope: {
          type: "string",
          enum: ["all", "my_projects", "bookmarks", "subprojects"],
          description:
            "Defaults to the project in the path. `subprojects` includes that project and its descendants. `all`, `my_projects`, and `bookmarks` replace this context with all visible projects, projects the current user belongs to, or the current user's bookmarked projects, respectively.",
        },
        all_words: {
          type: "string",
          description:
            "Require all words to match. Default is `true` (all words must match).\nSet to empty string to disable (any word matches). Any non-empty value enables this option.",
        },
        titles_only: {
          type: "string",
          description:
            "Search titles only. Default is `false`.\nAny non-empty value enables this option.",
        },
        issues: {
          type: "integer",
          enum: [1],
          description:
            "Include issues in search results. Any non-empty value enables this search type.\nIf no search type parameters are specified, all types are searched.",
        },
        news: {
          type: "integer",
          enum: [1],
          description:
            "Include news in search results. Any non-empty value enables this search type.\nIf no search type parameters are specified, all types are searched.",
        },
        wiki_pages: {
          type: "integer",
          enum: [1],
          description:
            "Include wiki pages in search results. Any non-empty value enables this search type.\nIf no search type parameters are specified, all types are searched.",
        },
        documents: {
          type: "integer",
          enum: [1],
          description:
            "Include documents in search results. Any non-empty value enables this search type.\nIf no search type parameters are specified, all types are searched.",
        },
        changesets: {
          type: "integer",
          enum: [1],
          description:
            "Include changesets in search results. Any non-empty value enables this search type.\nIf no search type parameters are specified, all types are searched.",
        },
        messages: {
          type: "integer",
          enum: [1],
          description:
            "Include forum messages in search results. Any non-empty value enables this search type.\nIf no search type parameters are specified, all types are searched.",
        },
        open_issues: {
          type: "string",
          description:
            "Only return open issues. Default is `false`.\nAny non-empty value enables this option.",
        },
        attachments: {
          type: "string",
          enum: ["0", "1", "only"],
          description:
            "Search attachment metadata (filenames and descriptions) associated with searchable records; file contents are not searched. `0` (default) searches record fields only, `1` searches record fields and attachment metadata, and `only` searches attachment metadata only. If `titles_only` is enabled, attachment metadata is searched only when this parameter is `only`.",
        },
        projects: {
          type: "integer",
          enum: [1],
          description:
            "Include matching projects when the effective scope covers multiple projects or is global. Any non-empty value enables project results.",
        },
        pageSize: {
          description: "Items per request. Default 100, the server maximum.",
          type: "integer",
          minimum: 1,
        },
      },
      required: ["project_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "list", schema: { ...outSearch, $schema: DRAFT } },
  },
  {
    id: "getFiles",
    namespace: "files",
    verb: "list",
    title: "List files",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Files#GET",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        project_id: { anyOf: [{ type: "integer" }, { type: "string" }] },
        sort: {
          type: "string",
          description:
            "Sort field and optional direction: `filename`, `created_on`, `size`, or `downloads`, followed by `:asc` or `:desc`. Defaults to `filename:asc`.",
        },
      },
      required: ["project_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "list", schema: { ...outFile, $schema: DRAFT } },
  },
  {
    id: "createFile",
    namespace: "files",
    verb: "create",
    title: "Create file",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Files#POST",
    method: "POST",
    safety: "write",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        project_id: { anyOf: [{ type: "integer" }, { type: "string" }] },
        token: { type: "string" },
        version_id: { type: "integer" },
        filename: { type: "string" },
        description: { type: "string" },
        content_type: { type: "string" },
      },
      required: ["project_id", "token"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "getMyAccount",
    namespace: "myAccount",
    verb: "get",
    title: "Show my account",
    description: "",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_MyAccount#GET",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: { $schema: DRAFT, type: "object", properties: {}, additionalProperties: false },
    inlineUploads: null,
    output: {
      kind: "item",
      schema: {
        type: "object",
        properties: {
          id: { type: "integer" },
          login: { type: "string" },
          admin: { type: "boolean" },
          firstname: { type: "string" },
          lastname: { type: "string" },
          mail: { type: "string" },
          created_on: { type: "string", format: "date-time" },
          last_login_on: { type: ["string", "null"], format: "date-time" },
          api_key: {
            description: "Not returned when the request is authenticated via OAuth.",
            type: "string",
          },
          custom_fields: { type: "array", items: outCustomFieldValue },
        },
        required: [
          "id",
          "login",
          "admin",
          "firstname",
          "lastname",
          "mail",
          "created_on",
          "last_login_on",
        ],
        $schema: DRAFT,
      },
      optional: false,
    },
  },
  {
    id: "updateMyAccount",
    namespace: "myAccount",
    verb: "update",
    title: "Update my account",
    description:
      "Requests authenticated via OAuth are rejected with 403, regardless of the token's scopes.",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_MyAccount#PUT",
    method: "PUT",
    safety: "write",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        login: {
          description: "Administrator-only. Ignored for non-administrator users.",
          type: "string",
        },
        admin: {
          description: "Administrator-only. Ignored for non-administrator users.",
          type: "boolean",
        },
        firstname: { type: "string" },
        lastname: { type: "string" },
        mail: { type: "string" },
        language: { type: "string" },
        auth_source_id: {
          description: "Administrator-only. Ignored for non-administrator users.",
          type: ["integer", "null"],
        },
        mail_notification: {
          description: "`only_my_watches` needs Redmine 7.0 or newer.",
          type: "string",
          enum: [
            "all",
            "selected",
            "only_my_events",
            "only_assigned",
            "only_owner",
            "only_my_watches",
            "none",
          ],
        },
        notified_project_ids: { type: "array", items: { type: "integer" } },
        must_change_passwd: {
          description: "Administrator-only. Ignored for non-administrator users.",
          type: "boolean",
        },
        generate_password: {
          description: "Administrator-only. Ignored for non-administrator users.",
          type: "boolean",
        },
        status: {
          description: "Administrator-only. Ignored for non-administrator users.",
          type: "integer",
        },
        custom_fields: inCustomFields,
        custom_field_values: inCustomFieldValues,
        group_ids: {
          description: "Administrator-only. Ignored for non-administrator users.",
          type: "array",
          items: { type: "integer" },
        },
        pref: inPref,
      },
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "updateJournal",
    namespace: "journals",
    verb: "update",
    title: "Update journal",
    description:
      "On Redmine 6.1.0 to 6.1.3 and on 7.0.0, a journal left with empty `notes` and no property changes (`details`) is deleted. On 6.1.4, 7.0.1 and later it is kept and can still be updated, but the issue's `include=journals` response leaves it out until it has notes again.",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_Journals#Updating-a-journal",
    method: "PUT",
    safety: "write",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        journal_id: { type: "integer" },
        notes: {
          description:
            "On Redmine 6.1.0 to 6.1.3 and on 7.0.0, a journal left with empty `notes` and no property changes (`details`) is deleted. On 6.1.4, 7.0.1 and later it remains editable but is omitted from the issue's `include=journals` response until notes are added.",
          type: ["string", "null"],
        },
        private_notes: {
          description:
            "Mark the notes as private. Requires the Set notes as private permission. Private notes are visible to their author and users with the View private notes permission.",
          type: "boolean",
        },
      },
      required: ["journal_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "addRelatedIssue",
    namespace: "repositories",
    verb: "addRelatedIssue",
    title: "Add related issue",
    description: "",
    docsUrl: null,
    method: "POST",
    safety: "write",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        project_id: { anyOf: [{ type: "integer" }, { type: "string" }] },
        repository_id: { anyOf: [{ type: "integer" }, { type: "string" }] },
        revision: { type: "string" },
        issue_id: { type: "integer" },
      },
      required: ["project_id", "repository_id", "revision", "issue_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "removeRelatedIssue",
    namespace: "repositories",
    verb: "removeRelatedIssue",
    title: "Remove related issue",
    description: "",
    docsUrl: null,
    method: "DELETE",
    safety: "idempotent",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        project_id: { anyOf: [{ type: "integer" }, { type: "string" }] },
        repository_id: { anyOf: [{ type: "integer" }, { type: "string" }] },
        revision: { type: "string" },
        issue_id: { type: "integer" },
      },
      required: ["project_id", "repository_id", "revision", "issue_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "getWikiStartPage",
    namespace: "wiki",
    verb: "getStartPage",
    title: "Show wiki start page",
    description:
      "Returns the configured start page of the project wiki. When the start page is a title renamed or moved to another wiki with a redirect, Redmine answers 302. This call does not follow the redirect: it fails with `moved`, and its `page` holds the `project_id` and `wiki_page_title` that read the page by title.",
    docsUrl: "https://www.redmine.org/projects/redmine/wiki/Rest_WikiPages#Getting-a-wiki-page",
    method: "GET",
    safety: "read",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        project_id: { anyOf: [{ type: "integer" }, { type: "string" }] },
        include: {
          type: "array",
          items: { type: "string", enum: ["attachments"] },
          description:
            "List of associated data to include in the response.\nValues: `attachments` (file attachments)",
        },
        version: {
          type: "integer",
          description:
            "Historical version of the start page. Supply `version` again when following a redirect to read that version.",
        },
      },
      required: ["project_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "item", schema: { ...outWikiPage, $schema: DRAFT }, optional: false },
  },
  {
    id: "addWatchers",
    namespace: "watchers",
    verb: "add",
    title: "Add watchers to resources",
    description:
      "Adds users or regular groups as watchers of one or more resources. Requires permission to add watchers for each resource type and access to the selected projects. Redmine ignores unknown IDs and inactive users. It skips a user for each resource they cannot view.",
    docsUrl: null,
    method: "POST",
    safety: "write",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        user_id: { type: "integer" },
        user_ids: { type: "array", items: { type: "integer" } },
        object_type: {
          description:
            "Watchable resource type. For `wiki_page` and `message`, obtain resource IDs from search results.",
          type: "string",
          enum: ["issue", "wiki_page", "message"],
        },
        object_id: { anyOf: [{ type: "integer" }, { type: "array", items: { type: "integer" } }] },
      },
      required: ["object_type", "object_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "removeWatcherFromResources",
    namespace: "watchers",
    verb: "remove",
    title: "Remove a watcher from resources",
    description:
      "Removes a user or regular group as a watcher of the selected resources. Requires permission to delete watchers for each resource type and access to the selected projects.",
    docsUrl: null,
    method: "DELETE",
    safety: "idempotent",
    since: "6.1",
    until: null,
    stability: "alpha",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        object_type: {
          type: "string",
          enum: ["issue", "wiki_page", "message"],
          description:
            "Watchable resource type. For `wiki_page` and `message`, obtain resource IDs from search results.",
        },
        object_id: {
          type: "array",
          items: { type: "integer" },
          description: "Resource IDs from which to remove the watcher.",
        },
        user_id: {
          type: "integer",
          description: "ID of the user or regular group to remove as a watcher.",
        },
      },
      required: ["object_type", "object_id", "user_id"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
  {
    id: "deleteTimeEntries",
    namespace: "timeEntries",
    verb: "deleteMany",
    title: "Delete time entries",
    description:
      "Deletes the selected time entries. Unknown IDs are ignored if at least one entry is found. The current user must be allowed to delete every found entry.",
    docsUrl: null,
    method: "DELETE",
    safety: "idempotent",
    since: "6.1",
    until: null,
    stability: "stable",
    inputSchema: {
      $schema: DRAFT,
      type: "object",
      properties: {
        ids: {
          type: "array",
          items: { type: "integer" },
          description: "IDs of the records to delete.",
        },
      },
      required: ["ids"],
      additionalProperties: false,
    },
    inlineUploads: null,
    output: { kind: "empty" },
  },
];
