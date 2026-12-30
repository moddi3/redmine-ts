import type { Safety } from "../src/core/op.ts";

/** Text the overlay puts in place of what the spec says, and why. */
interface Replacement {
  replaces: string;
  text: string;
  reason: string;
}

export interface Overlay {
  namespaces: Readonly<Record<string, string>>;
  verbs: Readonly<Record<string, string>>;
  scopedDuplicates: Readonly<Record<string, { sibling: string; key: string }>>;
  inlineUploads: string;
  /**
   * Issue updates that take a client-only JournalProof under `key`. The client reads the issue's journals before
   * the write and strips the key, so it is typed in the input and left out of the catalog's inputSchema.
   */
  journalProof: { key: string; ops: ReadonlyArray<string> };
  aliases: Readonly<Record<string, string>>;
  shadowedSiblings: Readonly<Record<string, ReadonlyArray<string>>>;
  extras: ReadonlyArray<string>;
  coveredByExtras: Readonly<Record<string, string>>;
  keyset: Readonly<Record<string, string>>;
  /**
   * Filters whose `=` and `!` read only the first value and split it on commas, where Redmine's short syntax
   * splits on "|". A list sent as `a|b` matches `a` alone. Grouped by query class: Redmine builds every
   * operation of a group from the same query, so each filter is named once. Observed on Redmine 6.1 and 7.0.
   */
  commaLists: ReadonlyArray<{ ops: ReadonlyArray<string>; filters: ReadonlyArray<string> }>;
  /**
   * operationId -> nullable body fields that some Redmine releases ignore as `null` and clear as `""`. The client
   * sends `""` for a `null` there, and the generator rewrites the field's description to say so.
   * Issue#safe_attributes= skips a falsy `assigned_to_id` up to 6.1.6 and 7.0.3, and the client cannot tell those
   * from 6.1.7 and 7.0.4, which clear it with `null`. Every other nullable field of an update clears with `null`.
   */
  clearAsEmpty: Readonly<Record<string, ReadonlyArray<string>>>;
  filterSyntax: ReadonlyArray<{
    ops: ReadonlyArray<string>;
    filters: Readonly<Record<string, string>>;
    reason: string;
  }>;
  plainParams: Readonly<Record<string, Readonly<Record<string, string>>>>;
  queryIdIgnores: ReadonlyArray<{
    ops: ReadonlyArray<string>;
    params: ReadonlyArray<string>;
    reason: string;
  }>;
  filterWords: Readonly<Record<string, Readonly<Record<string, string>>>>;
  filterValues: Readonly<Record<string, string>>;
  /**
   * Filter name -> what `{contains: id}` matches. Redmine reads `~` on these id filters as a search of the issue
   * tree: IssueQuery#sql_for_parent_id_field and #sql_for_child_id_field, TimeEntryQuery#sql_for_issue_id_field.
   */
  subtrees: Readonly<Record<string, string>>;
  filterNotes: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /**
   * Filters IssueQuery and TimeEntryQuery add only `if project`, so a query without one project drops them with
   * no error. Grouped by query class like commaLists. Observed on 6.1 and 7.0: a `category_id` next to a list of
   * project ids returned issues of other categories.
   */
  projectScoped: ReadonlyArray<{ ops: ReadonlyArray<string>; filters: ReadonlyArray<string> }>;
  /**
   * Include values whose key the server leaves out when the collection is empty, so they must stay
   * optional instead of narrowing to required. Observed on Redmine 6.1 and 7.0.
   */
  sparseIncludes: ReadonlyArray<string>;
  safety: Readonly<Record<string, Safety>>;
  sentences: Readonly<Record<string, Replacement>>;
  descriptions: Readonly<Record<string, Replacement>>;
  queryIdOpening: Replacement;
  /**
   * Tags whose operations are stable; the rest are alpha. The spec's tag descriptions marked these Stable
   * through 7.0.1-r1, after the status column of https://www.redmine.org/projects/redmine/wiki/Rest_api,
   * and 7.0.2-r1 dropped them.
   */
  stableTags: ReadonlyArray<string>;
  resolved: Readonly<Record<string, string>>;
}

// Observed on 6.1 and 7.0: a list of two or more ids goes out in the long form, where Redmine compares
// project_id with the values alone, and an identifier there matches nothing.
const PROJECT_ID_NOTE =
  "One id or identifier also matches subprojects by default; two or more ids do not, and {not: id} excludes only that project. An identifier works only alone.";

/** Relation filter -> the relation it names, as the 6.1.3 and 7.0.2 specs worded it, in backticks that JSON keeps unescaped. */
const RELATIONS = {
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

const COMMENTS_SORTING =
  "The current user's `comments_sorting` preference reverses the order when set to `desc`.";

const OLDEST_FIRST: Replacement = {
  replaces: COMMENTS_SORTING,
  text: "This client keeps that order whatever the current user's `comments_sorting` preference; with `normalize: false`, a `desc` preference reverses it.",
  reason:
    "normalizeResponse puts journals, changesets and news comments oldest first, and the MCP server always normalizes, on 6.1 and 7.0: tests/contract/comments-sorting.test.ts.",
};

const AUTHOR_ROLE: Replacement = {
  replaces: "Filter by the author's role in the issue's project.",
  text: "Filter by the author's project role.",
  reason:
    "Shorter, so the MCP input schema of issues_list stays under Codex's 5,000 bytes. It drops which project, which is the issue's, as for every issue filter.",
};

const ASSIGNEE_ROLE: Replacement = {
  replaces: "Filter by the assignee's role in the issue's project.",
  text: "Filter by the assignee's project role.",
  reason: AUTHOR_ROLE.reason,
};

const PROJECT_STATUS: Replacement = {
  replaces:
    "Redmine ignores this filter when the project selected by the `project_id` query parameter has no subprojects.",
  text: "Ignored next to one `project_id` without subprojects.",
  reason:
    "The specs speak of the URL's project_id. listing.ts sends one project id as that parameter, and any other value in the long form, where no project is selected. The spec's sentence pushed the MCP input schema of issues_list over Codex's 5,000 bytes.",
};

const NO_TOKENS = {
  replaces:
    "If the query is omitted or has no usable tokens, Redmine returns an empty result and `total_count: null`.",
  text: "If the query is omitted or has no usable tokens, the result is empty and `total_count` is 0, where Redmine sends `null`.",
  reason:
    "wire.ts#decodePage counts the items when total_count is not a number; Redmine 6.1 and 7.0 send null: tests/contract/search.test.ts.",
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
    // Global search has no project scope: its `scope` values name sets of projects, and `subprojects` only works here.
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
  journalProof: { key: "expect", ops: ["updateIssue"] },
  extras: ["uploadAttachmentFile", "downloadAttachmentFile", "downloadThumbnail"],
  coveredByExtras: { downloadAttachmentById: "downloadAttachmentFile" },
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
          `Filter by \`${relation}\`.\nOperators: \`=\` (default), \`!\`, \`=p\`, \`=!p\`, \`!p\`, \`*o\`, \`!o\`, \`*\`, \`!*\``,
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
        "The specs from 6.1.6 and 7.0.3 on describe only the short-form project_id, one project and no operator. `where` sends anything else as the long form, where IssueQuery and TimeEntryQuery read project_id as a list filter with these values: tests/contract/project-filter.test.ts.",
    },
    {
      ops: ["getTimeEntries", "getTimeEntriesByProject"],
      filters: {
        "issue.parent_id":
          "Filter by issue's parent.\nFormat: `[operator]value[,value2,...]`\nOperators: `=` (immediate parent), `~` (ancestor at any depth, not the issue itself), `*` (any), `!*` (none)\nExamples: `1`, `1,2`, `~1`, `*`, `!*`",
      },
      reason:
        "The specs from 6.1.6 and 7.0.3 on describe the syntax in prose. TimeEntryQuery#sql_for_issue_parent_id_field on 6.1 and 7.0 splits `=` on any non-digit and matches `~` on strict descendants.",
    },
    {
      ops: ["getUsers"],
      filters: {
        is_member_of_group:
          "Filter by group membership.\nFormat: `[operator]value[|value2|...]`\nOperators: `=` (default), `!` (not equal), `*` (any), `!*` (none)\nExamples: `1|2`, `!3`, `*`",
      },
      reason:
        "The specs from 6.1.6 and 7.0.3 on name the operators in prose. UserQuery reads is_member_of_group as a list_optional filter on 6.1 and 7.0: tests/contract/users.test.ts.",
    },
  ],
  plainParams: {
    getUsers: {
      name: "The specs say Redmine always searches for a substring and reads an operator prefix as part of the search text.",
      group_id:
        "The specs call it a shortcut for one group ID that Redmine turns into is_member_of_group with `=`; the filter takes the operators.",
    },
  },
  queryIdIgnores: [
    {
      ops: ["getTimeEntries", "getTimeEntriesByProject"],
      params: ["from", "to"],
      reason:
        "TimeEntryQuery#build_from_params turns from and to into a spent_on filter, and retrieve_query skips it for a saved query. With query_id, from=2099-01-01 and to=2000-01-01 left the result unchanged, while alone each returned nothing, on 6.1.6 and 7.0.3. The specs from 6.1.7-r2 and 7.0.4-r4 on say so on `from` and `to`.",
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
    is_member_of_group: "group id",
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
  sentences: {
    "#/components/schemas/issue/properties/journals": OLDEST_FIRST,
    "#/components/schemas/issue/properties/changesets": OLDEST_FIRST,
    "#/components/schemas/news/properties/comments": OLDEST_FIRST,
    "#/components/requestBodies/update_journal/content/application~1json/schema/properties/journal/properties/notes":
      {
        replaces:
          "A journal with empty `notes` and no property changes (`details`) remains editable but is omitted from the issue's `include=journals` response until notes are added.",
        text: "On Redmine 6.1.0 to 6.1.3 and on 7.0.0, a journal left with empty `notes` and no property changes (`details`) is deleted. On 6.1.4, 7.0.1 and later it remains editable but is omitted from the issue's `include=journals` response until notes are added.",
        reason:
          "The same fact as overlay.descriptions.updateJournal: JournalsController#update destroyed such a journal until Redmine #44258, fixed in 6.1.4 and 7.0.1, and the client cannot tell the versions apart.",
      },
    "#/paths/~1issues.json/get": {
      replaces:
        "Redmine returns only open issues when the request omits `query_id`, `status_id`, and `f[]`. To restrict results by status with `f[]`, include `status_id` in the filter list.",
      text: "Without `query_id` or a `status_id` filter, only open issues are returned.",
      reason:
        "listing.ts#longForm adds status_id=o when it sends `f[]` without a status_id filter, so the client keeps the open default that Redmine drops for the long form: tests/contract/project-filter.test.ts.",
    },
    "#/paths/~1issues.json/get/parameters/author.role": AUTHOR_ROLE,
    "#/paths/~1issues.json/get/parameters/assigned_to_role": ASSIGNEE_ROLE,
    "#/paths/~1projects~1{project_id}~1issues.json/get/parameters/author.role": AUTHOR_ROLE,
    "#/paths/~1projects~1{project_id}~1issues.json/get/parameters/assigned_to_role": ASSIGNEE_ROLE,
    "#/paths/~1issues.json/get/parameters/project.status": PROJECT_STATUS,
    "#/paths/~1time_entries.json/get/parameters/project.status": PROJECT_STATUS,
    "#/paths/~1search.json/get/parameters/q": NO_TOKENS,
    "#/paths/~1projects~1{project_id}~1search.json/get/parameters/q": NO_TOKENS,
  },
  descriptions: {
    updateMembership: {
      replaces: "",
      text: "Warning: an empty `role_ids` answers 422 but still deletes the membership. Redmine saves the role assignments at once and removes a member left without roles.",
      reason:
        "Member#set_editable_role_ids assigns role_ids before the save that answers 422, and MemberRole#remove_member_if_empty destroys the member, on 6.1 and 7.0: tests/contract/memberships.test.ts. The 6.1.3 and 7.0.2 specs said so in the operation's description. The specs from 6.1.6 and 7.0.3 on moved it to membership.role_ids, where an MCP tool description does not show it.",
    },
    updateJournal: {
      replaces: "",
      text: "On Redmine 6.1.0 to 6.1.3 and on 7.0.0, a journal left with empty `notes` and no property changes (`details`) is deleted. On 6.1.4, 7.0.1 and later it is kept and can still be updated, but the issue's `include=journals` response leaves it out until it has notes again.",
      reason:
        "JournalsController#update destroyed such a journal until Redmine #44258, fixed in 6.1.4 and 7.0.1. The specs from 6.1.6 and 7.0.3 on describe only the fixed behavior, on the `notes` field, and the client cannot tell 6.1.3 from 6.1.4.",
    },
    getWikiPage: {
      replaces: "",
      text: "For a title renamed or moved to another wiki with a redirect, Redmine answers 302 to the page's current address. This call does not follow the redirect: it fails with `moved`, and its `page` holds the `project_id` and `wiki_page_title` to call again with.",
      reason:
        "The specs give no description and list a 302. The client follows no redirect to a wiki page, and the 302's Location names the current project and title, on 6.1 and 7.0: tests/contract/wiki.test.ts.",
    },
    getWikiPageByVersion: {
      replaces: "In a 302 response, the `Location` path retains the requested version number.",
      text: "Returns the requested content version. For a title renamed or moved to another wiki with a redirect, Redmine answers 302 to the page's current address. This call does not follow the redirect: it fails with `moved`, and its `page` holds the `project_id` and `wiki_page_title` to call again with.",
      reason:
        "The client follows no redirect to a wiki page, so the 302 reaches the caller as a `moved` error with the project and title from the Location, on 6.1 and 7.0: tests/contract/wiki.test.ts.",
    },
    deleteWikiPage: {
      replaces:
        "To delete the page after a 302 response, send a DELETE request using the project and title in `Location`.",
      text: "For a title renamed or moved to another wiki with a redirect, Redmine answers 302 and deletes nothing. This call does not follow the redirect: it fails with `moved`, and its `page` holds the page's current `project_id` and `wiki_page_title`. The client never repeats the delete there, so delete by those if that is the page you mean.",
      reason:
        "The client follows no redirect to a wiki page, so the 302 reaches the caller as a `moved` error with the project and title from the Location, on 6.1 and 7.0: tests/contract/wiki.test.ts.",
    },
    getWikiStartPage: {
      replaces: "Returns the configured start page of the project wiki.",
      text: "Returns the configured start page of the project wiki. When the start page is a title renamed or moved to another wiki with a redirect, Redmine answers 302. This call does not follow the redirect: it fails with `moved`, and its `page` holds the `project_id` and `wiki_page_title` that read the page by title.",
      reason:
        "The spec is silent on the 302 that WikiController#show sends when the configured start page is a redirect, on 6.1 and 7.0: measured with the start page set in the database, which project settings also allow, and with a start page moved to another project: tests/contract/wiki.test.ts.",
    },
  },
  queryIdOpening: {
    replaces: [
      "ID of a saved query for this list type. Redmine uses the saved filters and sort order. The `sort` parameter can override the saved order.",
      "Redmine ignores request filters, including `f[]`, unless the parameter description specifies an exception.",
      "A project-specific issue or time entry query requires the matching `project_id` in the URL path or query string.",
      "Redmine returns 404 if no query matches the ID in the request's project context, and 403 if the authenticated user cannot view the query.",
      "Use `GET /queries.json` with the corresponding `type` to list saved queries.",
    ].join("\n"),
    text: "ID of a saved query of this list type. Its filters and sort order apply, and `sort` overrides the order.",
    reason:
      "The spec says what Redmine reads from the URL. checkScope refuses filters beside query_id instead of letting Redmine ignore them, and a project's saved query needs `where.project_id`, so the generator says that. The MCP input schema of issues_list must stay under Codex's 5,000 bytes, which the spec's text passes.",
  },
  stableTags: ["Issues", "Projects", "Users", "Time Entries", "News"],
  resolved: {
    "#/paths/~1attachments~1thumbnail~1{attachment_id}/get/responses/200":
      "Redmine 6.1 makes thumbnails only of images and PDFs and serves a PDF's as image/png (Attachment#thumbnailable?, AttachmentsController#detect_content_type), so image/* holds for both versions.",
  },
};
