// The only hand-written generator input. The generator checks that every key names a real tag,
// operation, filter or conflict, so a spec update cannot leave a stale decision behind.

import type { Safety } from "../src/core/op.ts";

export interface Overlay {
  /** Tag -> namespace, where camelCasing the tag reads badly. */
  namespaces: Readonly<Record<string, string>>;
  /** operationId -> verb, where the derived verb collides or misleads. */
  verbs: Readonly<Record<string, string>>;
  /**
   * Scoped variants hidden from namespaces because their global sibling takes the scope as an input key.
   * The generator proves the sibling has that key.
   */
  scopedDuplicates: Readonly<Record<string, { sibling: string; key: string }>>;
  /**
   * The component schema of Redmine's attach-by-token list. Every JSON body field that references it is marked
   * `body.uploads`, and the client uploads its `file` entries before it sends the record. The generator proves
   * the component is an array of objects with a string `token`, that a body uses it only as a top-level field,
   * and that a top-level field named `uploads` uses nothing else.
   */
  inlineUploads: string;
  /**
   * operationId -> the operation it duplicates under another method or path, such as PATCH beside PUT. Hidden from
   * namespaces; the generator proves both take the same input and return the same kind of response.
   */
  aliases: Readonly<Record<string, string>>;
  /**
   * operationId -> top-level body fields left out of the input because the envelope carries a field of the same
   * name that Redmine reads first. The generator proves the input keeps that name.
   */
  shadowedSiblings: Readonly<Record<string, readonly string[]>>;
  /** Binary operations replaced by hand-written Extras. */
  extras: readonly string[];
  /** List operations that support keyset walks, and their id filter. */
  keyset: Readonly<Record<string, string>>;
  /**
   * Filters whose `=` and `!` read only the first value and split it on commas, where Redmine's short syntax
   * splits on "|". A list sent as `a|b` matches `a` alone. Grouped by query class: Redmine builds every
   * operation of a group from the same query, so each filter is named once. Observed on Redmine 6.1 and 7.0:
   * .audit/probes/id-list-filters.out.txt.
   */
  commaLists: readonly { ops: readonly string[]; filters: readonly string[] }[];
  /**
   * operationId -> nullable body fields that Redmine ignores as `null` and clears as `""`. The client sends `""`
   * for a `null` there. Issue#safe_attributes= skips a falsy `assigned_to_id`, and every other nullable field
   * of an update clears with `null`: .audit/probes/clear-fields.out.txt.
   */
  clearAsEmpty: Readonly<Record<string, readonly string[]>>;
  /**
   * Filter name -> its description in the spec's format, for filters whose spec description has no `Operators:`
   * line, grouped like commaLists. A referenced schema's description, such as `relation_filter`, follows it as
   * more of the raw syntax.
   */
  filterSyntax: readonly {
    ops: readonly string[];
    filters: Readonly<Record<string, string>>;
    reason: string;
  }[];
  /** Filter name -> words compiled to operator codes. Words whose code a filter lacks are dropped. */
  filterWords: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /** Filter name -> what its value is, for filters whose spec neither lists values nor implies a kind. */
  filterValues: Readonly<Record<string, string>>;
  /**
   * Filter name -> what `{contains: id}` matches. Redmine reads `~` on these id filters as a search of the issue
   * tree: IssueQuery#sql_for_parent_id_field and #sql_for_child_id_field, TimeEntryQuery#sql_for_issue_id_field.
   */
  subtrees: Readonly<Record<string, string>>;
  /** operationId -> filter -> a sentence appended to the first line of the filter's description. */
  filterNotes: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /**
   * Filters IssueQuery and TimeEntryQuery add only `if project`, so a query without one project drops them with
   * no error. Grouped by query class like commaLists. Observed on 6.1 and 7.0: a `category_id` next to a list of
   * project ids returned issues of other categories.
   */
  projectScoped: readonly { ops: readonly string[]; filters: readonly string[] }[];
  /**
   * Include values whose key the server leaves out when the collection is empty, so they must stay
   * optional instead of narrowing to required. Observed on Redmine 6.1 and 7.0:
   * .audit/probes/includes.out.txt and .audit/probes/redmine-behavior.out.txt.
   */
  sparseIncludes: readonly string[];
  safety: Readonly<Record<string, Safety>>;
  /** operationId -> a description that replaces the spec's, which is `replaces` ("" when the spec has none). */
  descriptions: Readonly<Record<string, { replaces: string; text: string; reason: string }>>;
  /**
   * Tags whose operations are stable; the rest are alpha. The spec's tag descriptions marked these Stable
   * through 7.0.1-r1, after the status column of https://www.redmine.org/projects/redmine/wiki/Rest_api,
   * and 7.0.2-r1 dropped them.
   */
  stableTags: readonly string[];
  /** JSON pointer of a non-additive change -> why the latest shape is right. */
  resolved: Readonly<Record<string, string>>;
}

// Observed on 6.1 and 7.0: a list of two or more ids goes out in the long form, where Redmine compares
// project_id with the values alone, and an identifier there matches nothing.
const PROJECT_ID_NOTE =
  "One id or identifier also matches subprojects by default; two or more ids do not, and {not: id} excludes only that project. An identifier works only alone.";

const MOVED_TO_COMPONENT =
  "The 7.0.3 spec moved this inline shape into a named component with the same structure, and the 6.1.6 spec keeps it inline, so the shape holds for both versions.";

const ONLY_MY_WATCHES =
  "Redmine 7.0 added only_my_watches. Redmine 6.1 answers it with 422 and `Email notifications is not included in the list`.";

/** Relation filter -> the relation it names, as the 6.1.3 and 7.0.2 specs worded it, in backticks that JSON keeps unescaped. */
const RELATIONS: Readonly<Record<string, string>> = {
  relates: "relates to",
  duplicates: "duplicates",
  duplicated: "duplicated by",
  blocks: "blocks",
  blocked: "blocked by",
  precedes: "precedes",
  follows: "follows",
  copied_to: "copied to",
  copied_from: "copied from",
};

export const overlay: Overlay = {
  namespaces: {
    "Issue Relations": "relations",
    "Wiki Pages": "wiki",
    "Project Memberships": "memberships",
  },
  verbs: {
    getCurrentUser: "current",
    getWikiPageByVersion: "getVersion",
    getIssuePriorities: "listIssuePriorities",
    getTimeEntryActivities: "listTimeEntryActivities",
    getDocumentCategories: "listDocumentCategories",
    // news.listByProject predates getNewsList's project_id and stays visible so callers keep it. Global search
    // has no project scope (its `scope` values name sets of projects, and `subprojects` only works here).
    getNewsListByProject: "listByProject",
    getSearchByProject: "listByProject",
    deleteIssues: "deleteMany",
    deleteTimeEntries: "deleteMany",
    getWikiStartPage: "getStartPage",
    removeWatcherFromResources: "remove",
  },
  scopedDuplicates: {
    getIssuesByProject: { sibling: "getIssues", key: "project_id" },
    createIssueUnderProject: { sibling: "createIssue", key: "project_id" },
    getTimeEntriesByProject: { sibling: "getTimeEntries", key: "project_id" },
    createTimeEntryUnderProject: { sibling: "createTimeEntry", key: "project_id" },
    createTimeEntryUnderIssue: { sibling: "createTimeEntry", key: "issue_id" },
  },
  aliases: {
    updateIssueViaPatch: "updateIssue",
    updateProjectViaPatch: "updateProject",
    archiveProjectViaPost: "archiveProject",
    unarchiveProjectViaPost: "unarchiveProject",
    closeProjectViaPost: "closeProject",
    reopenProjectViaPost: "reopenProject",
    updateMembershipViaPatch: "updateMembership",
    updateUserViaPatch: "updateUser",
    updateTimeEntryViaPatch: "updateTimeEntry",
    updateNewsViaPatch: "updateNews",
    updateVersionViaPatch: "updateVersion",
    updateWikiPageViaPatch: "updateWikiPage",
    updateAttachmentViaPut: "updateAttachment",
    updateIssueCategoryViaPatch: "updateIssueCategory",
    updateGroupViaPatch: "updateGroup",
    updateJournalViaPatch: "updateJournal",
  },
  // WatchersController#create reads watcher[user_ids] or watcher[user_id], and the top-level user_id only
  // without `watcher`, on 6.1 and 7.0.
  shadowedSiblings: { addWatcher: ["user_id"], addWatchers: ["user_id"] },
  inlineUploads: "uploads",
  // attachments.download covers downloadAttachmentById, the same file without the filename in the path.
  extras: [
    "uploadAttachmentFile",
    "downloadAttachmentFile",
    "downloadAttachmentById",
    "downloadThumbnail",
  ],
  keyset: { getIssues: "issue_id" },
  clearAsEmpty: { updateIssue: ["assigned_to_id"] },
  commaLists: [
    {
      ops: ["getIssues", "getIssuesByProject"],
      filters: [
        "issue_id",
        "parent_id",
        "child_id",
        "done_ratio",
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
    { ops: ["getTimeEntries", "getTimeEntriesByProject"], filters: ["issue.parent_id"] },
  ],
  filterSyntax: [
    {
      ops: ["getIssues", "getIssuesByProject"],
      filters: Object.fromEntries(
        Object.entries(RELATIONS).map(([name, relation]) => [
          name,
          `Filter by \`${relation}\` relation.\nOperators: \`=\` (default), \`!\`, \`=p\`, \`=!p\`, \`!p\`, \`*o\`, \`!o\`, \`*\`, \`!*\``,
        ]),
      ),
      reason:
        "6.1.6-r1 and 7.0.3-r1 moved the syntax into relation_filter prose. The codes are Query.operators_by_filter_type[:relation] on 6.1 and 7.0.",
    },
    {
      ops: ["getIssues", "getTimeEntries"],
      filters: {
        project_id:
          "Filter by project.\nFormat: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal)\nSpecial values: `mine` (projects where current user is a member), `bookmarks` (bookmarked projects)\nExamples: `1|2`, `mine`, `!mine`",
      },
      reason:
        "The 6.1.6 and 7.0.3 specs describe only the short-form project_id, one project and no operator. `where` sends anything else as the long form, where IssueQuery and TimeEntryQuery read project_id as a list filter with these values: tests/contract/project-filter.test.ts.",
    },
    {
      ops: ["getTimeEntries", "getTimeEntriesByProject"],
      filters: {
        "issue.parent_id":
          "Filter by issue's parent.\nFormat: `[operator]value[,value2,...]`\nOperators: `=` (immediate parent), `~` (ancestor at any depth, not the issue itself), `*` (any), `!*` (none)\nExamples: `1`, `1,2`, `~1`, `*`, `!*`",
      },
      reason:
        "The 6.1.6 and 7.0.3 specs describe the syntax in prose. TimeEntryQuery#sql_for_issue_parent_id_field on 6.1 and 7.0 splits `=` on any non-digit and matches `~` on strict descendants.",
    },
  ],
  filterWords: { status_id: { open: "o", closed: "c", any: "*" } },
  projectScoped: [
    { ops: ["getIssues", "getIssuesByProject"], filters: ["category_id", "subproject_id"] },
    {
      ops: ["getTimeEntries", "getTimeEntriesByProject"],
      filters: ["issue.category_id", "subproject_id"],
    },
  ],
  filterValues: {
    "author.group": "group id",
    member_of_group: "group id",
    "user.group": "group id",
    "author.role": "role id",
    assigned_to_role: "role id",
    "user.role": "role id",
    twofa_scheme: "scheme name, such as `totp`",
  },
  subtrees: {
    parent_id: "a parent at any depth",
    child_id: "a child at any depth",
    issue_id: "the issue and its subtasks",
    "issue.parent_id": "a parent at any depth",
  },
  filterNotes: {
    getIssues: { project_id: PROJECT_ID_NOTE },
    getTimeEntries: { project_id: PROJECT_ID_NOTE },
  },
  sparseIncludes: [
    "children",
    "relations",
    "trackers",
    "issue_categories",
    "time_entry_activities",
    "issue_custom_fields",
    "auth_source",
  ],
  safety: {},
  descriptions: {
    updateMembership: {
      replaces: "",
      text: "Warning: an empty `role_ids` answers 422 but still deletes the membership. Redmine saves the role assignments at once and removes a member left without roles.",
      reason:
        "Member#set_editable_role_ids assigns role_ids before the save that answers 422, and MemberRole#remove_member_if_empty destroys the member, on 6.1 and 7.0: tests/contract/memberships.test.ts. The 6.1.3 and 7.0.2 specs said so, and the 6.1.6 and 7.0.3 specs dropped it.",
    },
    updateJournal: {
      replaces: "",
      text: "On Redmine 6.1.0 to 6.1.3 and on 7.0.0, a journal left with empty `notes` and no property changes (`details`) is deleted. On 6.1.4, 7.0.1 and later it is kept and can still be updated, but the issue's `include=journals` response leaves it out until it has notes again.",
      reason:
        "JournalsController#update destroyed such a journal until Redmine #44258, fixed in 6.1.4 and 7.0.1. The 6.1.6 and 7.0.3 specs describe only the fixed behavior, on the `notes` field, and the client cannot tell 6.1.3 from 6.1.4.",
    },
  },
  stableTags: ["Issues", "Projects", "Users", "Time Entries", "News"],
  resolved: {
    "#/components/schemas/custom_field_value/properties/value": MOVED_TO_COMPONENT,
    "#/components/schemas/custom_fields/items/properties/value": MOVED_TO_COMPONENT,
    "#/components/schemas/custom_field_values/additionalProperties": MOVED_TO_COMPONENT,
    "#/components/schemas/pref/properties/auto_watch_on/items":
      "Redmine 7.0 added issue_assigned_to_me to UserPreference::AUTO_WATCH_ON_OPTIONS. Redmine 6.1 never returns it.",
    "#/paths/~1issues~1{issue_id}~1watchers.{format}/post/requestBody/content/application~1json/schema":
      MOVED_TO_COMPONENT,
    "#/paths/~1issues~1{issue_id}~1watchers.{format}/post/requestBody/content/application~1json/schema/properties/user_id":
      MOVED_TO_COMPONENT,
    "#/paths/~1issues~1{issue_id}~1watchers.{format}/post/requestBody/content/application~1json/schema/properties/watcher":
      MOVED_TO_COMPONENT,
    "#/paths/~1projects~1{project_id}~1memberships.{format}/post/requestBody/content/application~1json/schema/properties/membership":
      MOVED_TO_COMPONENT,
    "#/paths/~1projects~1{project_id}~1memberships.{format}/post/requestBody/content/application~1json/schema/properties/membership/properties/user_id":
      MOVED_TO_COMPONENT,
    "#/paths/~1projects~1{project_id}~1memberships.{format}/post/requestBody/content/application~1json/schema/properties/membership/properties/role_ids":
      MOVED_TO_COMPONENT,
    "#/paths/~1projects~1{project_id}~1memberships.{format}/post/requestBody/content/application~1json/schema/properties/membership/properties/user_ids":
      MOVED_TO_COMPONENT,
    "#/paths/~1users.{format}/post/requestBody/content/application~1json/schema/properties/user/properties/mail_notification":
      ONLY_MY_WATCHES,
    "#/paths/~1users~1{user_id}.{format}/put/requestBody/content/application~1json/schema/properties/user/properties/mail_notification":
      ONLY_MY_WATCHES,
    "#/paths/~1users~1{user_id}.{format}/patch/requestBody/content/application~1json/schema/properties/user/properties/mail_notification":
      ONLY_MY_WATCHES,
    "#/paths/~1attachments~1thumbnail~1{attachment_id}/get/responses/200":
      "Redmine 6.1 makes thumbnails only of images and PDFs and serves a PDF's as image/png (Attachment#thumbnailable?, AttachmentsController#detect_content_type), so image/* holds for both versions.",
    "#/paths/~1my~1account.{format}/put/requestBody/content/application~1json/schema/properties/user/properties/mail_notification":
      ONLY_MY_WATCHES,
  },
};
