import type { RedmineVersion } from "../generated/versions.ts";
import type { Access } from "./config.ts";
import type { UploadEntry } from "./files.ts";
import type { Journal, JournalRefusal } from "./journals.ts";
import type { HttpMethod } from "./op.ts";

export type RedmineErrorData =
  /** Messages are raw and localized to the API user's language. Display them, never match on them. */
  | { kind: "validation"; status: 422; messages: ReadonlyArray<string> }
  | { kind: "unauthorized"; status: 401 }
  /** Also what a disabled REST API looks like. */
  | { kind: "forbidden"; status: 403 }
  /** `hint` explains likely causes, e.g. an operation newer than an undeclared server version. */
  | { kind: "not_found"; status: 404; hint?: string }
  /**
   * A stale edit. A wiki `version` answers 409. An issue `lock_version` answers 422 with an empty errors
   * array, so a 422 is a conflict only when the request carried `lock_version`. Re-read, merge, resend.
   */
  | { kind: "conflict"; status: 409 | 422 }
  /**
   * Nothing was sent: an update with `expect` found journals the caller had not seen. "journals_since" means a
   * journal above `last_journal_id` is visible. "journal_unknown" means `last_journal_id` is not 0 and names no
   * journal of the issue that this user can see, because it was deleted, hidden or belongs to another issue.
   * `journals` holds the visible journals above `last_journal_id`, ascending by id. It is left out of toJSON and
   * of the enumerable properties, because notes are user text. Read them and retry with `newest_journal_id`.
   */
  | {
      kind: "conflict";
      reason: JournalRefusal;
      issue_id: number;
      last_journal_id: number;
      newest_journal_id: number | null;
      journals: ReadonlyArray<Journal>;
    }
  /** Nothing was sent: the key is not an admin's, and Redmine would silently run the request as the key's own user. */
  | { kind: "switch_user_rejected"; login: string; reason: "not_admin" }
  /** Redmine answered 412: X-Redmine-Switch-User named an unknown or inactive login. */
  | { kind: "switch_user_rejected"; login: string; reason: "rejected_by_server"; status: 412 }
  | { kind: "not_acceptable"; status: 406 }
  /**
   * A redirect to `location` that the client did not follow, so nothing was sent there. `page` names the wiki page
   * of this Redmine that `location` points at: call again with it. `hint` says why the client stopped. `base_url` is
   * the `baseUrl` to set when `location` is this API path at another address, if that address is the server's. A
   * browser hides `location`, and `status` is then 0.
   */
  | {
      kind: "moved";
      status: number;
      location?: string;
      page?: { project_id: string; wiki_page_title: string };
      hint?: string;
      base_url?: string;
    }
  /** Any other status. `body` is truncated to 2 KiB. */
  | { kind: "http"; status: number; body: string }
  | {
      kind: "protocol";
      reason:
        | "non_json"
        | "bad_json"
        | "pagination_stalled"
        | "pagination_offset_mismatch"
        | "page_cap";
      hint: string;
    }
  /** A 2xx answer to a `GET` of one record without an object under the root key, such as a proxy's own JSON. */
  | { kind: "protocol"; reason: "missing_record"; hint: string; status: number; body: string }
  | { kind: "network"; message: string }
  /**
   * A bearer `token()` threw or rejected, so this request was not sent. Earlier requests of the same call, such as
   * uploads or pages, may have reached Redmine. `cause` holds the error. Never retried.
   */
  | { kind: "credentials"; message: string }
  | { kind: "timeout"; after_ms: number }
  | { kind: "aborted" }
  /** Refused before the network: the declared server version lacks this operation. */
  | {
      kind: "unsupported_version";
      declared: RedmineVersion;
      since: RedmineVersion;
      until: RedmineVersion | null;
    }
  /**
   * Refused before sending: the client's `access` mode does not allow this HTTP method. With `deletes`, the method
   * is allowed, and `deletes` says what this update would make Redmine delete. A membership update reads the
   * membership first, and a failed read rejects with its own error.
   */
  | { kind: "access_denied"; access: Exclude<Access, "full">; method: HttpMethod; deletes?: string }
  /** Refused before the network: bad config, unknown filter key or operator, conflicting paging options. */
  | { kind: "invalid_input"; detail: string }
  | { kind: "transition_not_allowed"; wanted: number; allowed: ReadonlyArray<number> };

export type ErrorKind = RedmineErrorData["kind"];

export interface ErrorContext {
  op?: string;
  /** X-Request-Id from Rails, for server log lookups. */
  request_id?: string;
  cause?: unknown;
  uploads?: Array<UploadEntry>;
}

type WithoutJournals<D> = D extends { journals: unknown } ? Omit<D, "journals"> : D;

const CROSS_COPY_BRAND = Symbol.for("@redmine-ts/sdk/RedmineError");

export class RedmineError<D extends RedmineErrorData = RedmineErrorData> extends Error {
  override readonly name = "RedmineError";
  readonly data: D;
  readonly op: string | undefined;
  readonly request_id: string | undefined;
  /**
   * Set when a create or update with `file` entries in `uploads` fails after its checks passed: your entries in
   * order, a fresh array, with each file Redmine acknowledged replaced by its UploadRef. Redmine keeps those
   * uploads unattached until an admin prunes them, so pass this array back as `uploads` to retry without
   * sending them again. An entry that still has `file` was not acknowledged, and Redmine may still have stored
   * it if the response was lost. Left out of toJSON and of the enumerable properties, because a token lets any
   * user who can edit some record attach the file and read it.
   */
  declare readonly uploads: Array<UploadEntry> | undefined;

  constructor(data: D, context: ErrorContext = {}) {
    super(describe(data, context.op), { cause: context.cause });
    this.data = data;
    this.op = context.op;
    this.request_id = context.request_id;
    Object.defineProperty(this, "uploads", { value: context.uploads, enumerable: false });
    Object.defineProperty(this, CROSS_COPY_BRAND, { value: true });
  }

  get kind(): D["kind"] {
    return this.data.kind;
  }

  /**
   * `if (RedmineError.is(e, "validation")) e.data.messages`. Recognises an error from another copy of the SDK,
   * where `instanceof` fails.
   */
  static is(e: unknown): e is RedmineError;
  static is<K extends ErrorKind>(
    e: unknown,
    kind: K,
  ): e is RedmineError<Extract<RedmineErrorData, { kind: K }>>;
  static is(e: unknown, kind?: ErrorKind): boolean {
    return isRedmineError(e) && (kind === undefined || e.data.kind === kind);
  }

  /**
   * `cause` is dropped: exotic fetch implementations may attach request details to it. `uploads` is dropped too,
   * and so are the `journals` of a journal conflict.
   */
  toJSON(): {
    name: string;
    message: string;
    op: string | undefined;
    request_id: string | undefined;
  } & WithoutJournals<D> {
    // The spread copies only enumerable properties, and a journal conflict's `journals` is not one.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    return {
      name: this.name,
      message: this.message,
      op: this.op,
      request_id: this.request_id,
      ...this.data,
    } as ReturnType<RedmineError<D>["toJSON"]>;
  }
}

function describe(data: RedmineErrorData, op: string | undefined): string {
  const where = op ? ` on ${op}` : "";
  switch (data.kind) {
    case "validation":
      return `Redmine rejected the request${where}: ${data.messages.join("; ")}`;
    case "unauthorized":
    case "forbidden":
    case "not_acceptable":
      return `Redmine answered ${data.status} (${data.kind})${where}`;
    case "not_found":
      return `Redmine answered 404${where}${data.hint ? `: ${data.hint}` : ""}`;
    case "conflict":
      return "reason" in data
        ? journalConflict(data, op)
        : `Redmine reported a conflicting edit${where} (${data.status}): re-read the record and retry`;
    case "switch_user_rejected":
      return data.reason === "not_admin"
        ? `Cannot act as ${data.login}${where}: the API key does not belong to an admin, so Redmine would ignore the switch`
        : `Redmine refused to switch to user ${data.login}${where} (412)`;
    case "moved":
      return data.page === undefined
        ? `Redmine answered ${data.location === undefined ? `a redirect${where}` : `${data.status}${where}, a redirect to ${data.location}`}. Nothing was sent there.${data.hint === undefined ? "" : ` ${data.hint}`}${data.base_url === undefined ? "" : ` If that is the server's address, set baseUrl to ${data.base_url}.`}`
        : `The wiki page moved to "${data.page.wiki_page_title}" in project "${data.page.project_id}"${where}: call ${op === "getWikiStartPage" ? "wiki.get" : "again"} with that project and title`;
    case "http":
      return `Redmine answered ${data.status}${where}`;
    case "protocol":
      return `Unexpected response${where} (${data.reason}): ${data.hint}`;
    case "network":
      return `Network error${where}: ${data.message}`;
    case "credentials":
      return `The bearer token() failed${where}: ${data.message}`;
    case "timeout":
      return `Timed out after ${data.after_ms} ms${where}`;
    case "aborted":
      return `Aborted${where}`;
    case "unsupported_version":
      return `${op ?? "This operation"} needs Redmine ${data.since}${data.until ? ` to ${data.until}` : "+"}, but the client declared ${data.declared}`;
    case "access_denied":
      return data.deletes === undefined
        ? `${op ?? "This request"} sends ${data.method}, which a client with access "${data.access}" refuses; nothing was sent`
        : `A client with access "${data.access}" refused ${op ?? "this request"}, because ${data.deletes}. Nothing was changed`;
    case "invalid_input":
      return `Invalid input${where}: ${data.detail}`;
    case "transition_not_allowed":
      return `Status ${data.wanted} is not an allowed transition (allowed: ${data.allowed.join(", ") || "none"})`;
    default: {
      const exhaustive: never = data;
      return String(exhaustive);
    }
  }
}

/** Names ids and a count, never notes: messages end up in logs. */
function journalConflict(
  data: Extract<RedmineErrorData, { reason: JournalRefusal }>,
  op: string | undefined,
): string {
  const { issue_id, last_journal_id: last, newest_journal_id: newest } = data;
  const refused = `Refused ${op ?? "the update"}, and nothing was sent`;
  const retry = `retry with expect.last_journal_id ${newest ?? 0}`;
  if (data.reason === "journal_unknown") {
    return `${refused}: journal ${last} is not a journal of issue ${issue_id} that this user can see. Read the issue again, then ${retry}`;
  }
  // forLog-style copies rebuild the error from its enumerable data, which leaves journals out.
  const count = data.journals?.length;
  const some = count === undefined ? "journals" : count === 1 ? "1 journal" : `${count} journals`;
  return `${refused}: issue ${issue_id} has ${some} newer than journal ${last}, the newest ${newest}. Read them, then ${retry}`;
}

export function isRedmineError(e: unknown): e is RedmineError {
  return typeof e === "object" && e !== null && CROSS_COPY_BRAND in e;
}
