import { RedmineError } from "@redmine-ts/sdk";
import type { CustomField, CustomFieldValue, IdName, User } from "@redmine-ts/sdk";
import type { Client } from "../tools.ts";
import { MAX_MEMBERS, projectMembers } from "./lookups.ts";
import type { Lookups } from "./lookups.ts";
import { nameMatch, nameWords, RANK } from "./names.ts";
import type { Rank } from "./names.ts";

export interface IssueUpdateByName {
  readonly issue_id: number;
  readonly status?: string;
  readonly tracker?: string;
  readonly priority?: string;
  /** "me", a login, a name, or a user id. null unassigns. */
  readonly assignee?: string | number | null;
  /** null clears it. */
  readonly target_version?: string | null;
  /** null clears it. */
  readonly category?: string | null;
  /**
   * Values by field name. A user field also takes user ids. An array sets a multiple-value field. null or ""
   * clears a field.
   */
  readonly custom_fields?: Readonly<
    Record<string, string | number | ReadonlyArray<string | number> | null>
  >;
}

export type UpdateField =
  | "status"
  | "tracker"
  | "priority"
  | "assignee"
  | "target_version"
  | "category"
  | "custom_field";

/** `id` is what Redmine stores: a number for a built-in field, a string for a custom field value. */
export interface FieldValue {
  readonly id: number | string;
  /** null when the custom field definitions were not read. */
  readonly name: string | null;
  /** Set on a person picked for this update. */
  readonly login?: string | null;
}

export interface FieldChange {
  readonly field: UpdateField;
  readonly custom_field?: IdName;
  readonly from: FieldValue | Array<FieldValue> | null;
  readonly to: FieldValue | Array<FieldValue> | null;
}

export interface PersonPick {
  readonly field: "assignee" | "custom_field";
  readonly custom_field?: IdName;
  readonly given: string | number;
  readonly id: number;
  readonly name: string;
  readonly login: string | null;
  /** "partial" is the one person whose name matched in part. "id": `given` was the user id. */
  readonly by: "me" | "id" | "login" | "name" | "partial";
}

export interface Candidate {
  readonly id: number | string;
  readonly name: string;
  /** Set on people. null when the user's record could not be read. */
  readonly login?: string | null;
}

export type Refusal = {
  readonly field: UpdateField;
  /** Absent when `given` names no custom field of the issue. */
  readonly custom_field?: IdName;
  readonly given: string | number;
} & (
  | { readonly kind: "ambiguous"; readonly candidates: Array<Candidate> }
  | {
      readonly kind: "unknown";
      readonly valid: Array<Candidate>;
      /** How many valid people were left out of `valid`. */
      readonly more?: number;
    }
  | { readonly kind: "transition_not_allowed"; readonly allowed: Array<Candidate> }
  | { readonly kind: "not_multiple" }
  /**
   * A one-word name, while the logins of the members were not all read, so it may be another member's
   * login. `candidates` are the members whose name matches it. Pass one's id instead.
   */
  | { readonly kind: "login_unchecked"; readonly candidates: Array<Candidate> }
  /** "me" names the key's user, who is not a member of the issue's project. */
  | { readonly kind: "not_member" }
  /** `given` names the same custom field as `same_as`, another name in the update. */
  | { readonly kind: "duplicate"; readonly same_as: string }
);

/** The ids that `rm.issues.update` takes. */
export interface IssueChanges {
  status_id?: number;
  tracker_id?: number;
  priority_id?: number;
  assigned_to_id?: number | null;
  fixed_version_id?: number | null;
  category_id?: number | null;
  custom_fields?: Array<{ id: number; value: string | Array<string> }>;
}

export interface ResolvedIssueUpdate {
  readonly issue: { readonly id: number; readonly subject: string; readonly project: IdName };
  /** Only the fields that change. Send nothing while `refusals` is not empty. */
  readonly changes: IssueChanges;
  readonly diff: Array<FieldChange>;
  readonly picks: Array<PersonPick>;
  readonly refusals: Array<Refusal>;
  /**
   * How custom fields were read, when the update names any. "definitions": an admin key read their
   * formats and possible values, and values were matched by name. "issue": the field names came from
   * the issue, and values go to Redmine as given, which answers 422 to a wrong one.
   */
  readonly custom_fields_from?: "definitions" | "issue";
  /** The project has more than `MAX_MEMBERS` members, and only the first were searched. */
  readonly more_members?: true;
}

/**
 * A non-admin key can read logins only one user at a time, so it checks logins in projects up to this size.
 * An admin key searches logins, and reads up to `MAX_MEMBERS` users that match.
 */
export const MAX_LOGIN_LOOKUPS = 25;

/** The most people an unknown-person refusal lists. */
export const MAX_LISTED_PEOPLE = 25;

/**
 * Maps the names in an issue update to ids and checks them: against the issue's allowed statuses,
 * the project's trackers, open versions, categories and members, and the custom fields. Sends no write.
 * A name that matches exactly is taken, then one that alone matches in part. For a person, an exact
 * login counts as an exact match too. Several matches, or none, are refusals.
 */
export async function resolveIssueUpdate(
  rm: Client,
  lookups: Lookups,
  update: IssueUpdateByName,
): Promise<ResolvedIssueUpdate> {
  const issue = await rm.issues.get({ issue_id: update.issue_id, include: ["allowed_statuses"] });
  const project = issue.project.id;
  const read = {
    trackers: once(async () => {
      const { trackers = [] } = await rm.projects.get({
        project_id: project,
        include: ["trackers"],
      });
      return trackers;
    }),
    versions: once(() => rm.versions.list({ project_id: project }).all()),
    categories: once(() => rm.issueCategories.list({ project_id: project }).all()),
    members: once(() => projectMembers(rm, project)),
    definitions: once(() => customFieldDefinitions(lookups)),
  };
  let moreMembers = false;
  const users = once(async () => {
    const { members, more } = await read.members();
    moreMembers = more;
    const byId = new Map<number, IdName>();
    for (const { user } of members) {
      if (user !== undefined) {
        byId.set(user.id, { id: user.id, name: user.name });
      }
    }
    return [...byId.values()];
  });
  const accounts = new Map<number, Promise<Account>>();
  const accountOf = (id: number): Promise<Account> => {
    let account = accounts.get(id);
    if (account === undefined) {
      account = rm.users.get({ user_id: id }).then(
        (user) => ({ login: user.login || null, locked: user.status === USER_STATUS_LOCKED }),
        (error: unknown) => {
          // Redmine answers 404 to a key without admin rights for a locked user.
          if (RedmineError.is(error, "not_found")) {
            return { login: null, locked: true };
          }
          if (RedmineError.is(error)) {
            return { login: null, locked: false };
          }
          throw error;
        },
      );
      accounts.set(id, account);
    }
    return account;
  };
  const loginOf = async (id: number): Promise<string | null> => (await accountOf(id)).login;
  const withLogins = (people: ReadonlyArray<IdName>): Promise<Array<Candidate>> =>
    Promise.all(
      people.map(async ({ id, name }, at) => ({
        id,
        name,
        login: at < MAX_LOGIN_LOOKUPS ? await loginOf(id) : null,
      })),
    );

  const findPerson = async (
    given: string | number,
    field: PersonPick["field"],
    custom_field: IdName | undefined,
  ): Promise<PersonPick | Refusal> => {
    const about = { field, ...(custom_field && { custom_field }), given };
    const people = await users();
    if (typeof given === "number") {
      return byId(given, about, people);
    }
    if (given.trim().toLowerCase() === "me") {
      const me = await lookups.currentUser();
      const member = people.find(({ id }) => id === me.id);
      if (member === undefined && !moreMembers) {
        return { ...about, kind: "not_member" };
      }
      return { ...about, id: me.id, name: member?.name ?? fullName(me), login: me.login, by: "me" };
    }
    const logins = await loginMatches(given, people);
    // Redmine refuses a locked user as assignee, so a locked candidate drops out and the name is matched again.
    const locked = new Set<number>();
    for (;;) {
      const found = choose(
        given,
        people.filter(({ id }) => !locked.has(id)),
        logins,
      );
      const ids = (
        "kind" in found
          ? "candidates" in found
            ? found.candidates.map(({ id }) => id)
            : []
          : [found.id]
      ).slice(0, MAX_LOGIN_LOOKUPS);
      const accounts = await Promise.all(ids.map(accountOf));
      const newlyLocked = ids.filter((_, at) => accounts[at]?.locked === true);
      if (newlyLocked.length === 0) {
        if (!("kind" in found)) {
          return { ...about, ...found, login: found.login ?? (await loginOf(found.id)) };
        }
        if (found.kind === "unknown") {
          return { ...about, ...found };
        }
        const candidates = await withLogins(found.candidates);
        // Logins are unique, so a candidate whose login is the name is the only person it can be.
        const own = candidates.find(
          (one) => one.login?.toLowerCase() === given.trim().toLowerCase(),
        );
        return found.kind === "login_unchecked" && own !== undefined
          ? { ...about, id: Number(own.id), name: own.name, login: own.login ?? null, by: "login" }
          : { ...about, ...found, candidates };
      }
      for (const id of newlyLocked) {
        locked.add(id);
      }
    }
  };

  /** The member with this id. Past `MAX_MEMBERS`, any user the key can read, as Redmine checks membership. */
  const byId = async (
    id: number,
    about: Pick<PersonPick, "field" | "custom_field" | "given">,
    people: ReadonlyArray<IdName>,
  ): Promise<PersonPick | Refusal> => {
    const member = people.find((person) => person.id === id);
    if (member !== undefined) {
      return { ...about, ...member, login: await loginOf(id), by: "id" };
    }
    const user = moreMembers
      ? await rm.users.get({ user_id: id }).catch((error: unknown) => {
          if (RedmineError.is(error)) {
            return undefined;
          }
          throw error;
        })
      : undefined;
    return user === undefined
      ? { ...about, ...unknownPerson(people) }
      : { ...about, id, name: fullName(user), login: user.login || null, by: "id" };
  };

  /**
   * The members whose login is `given`, or `undefined` when the logins were not all read. A login holds
   * no space, so a name with one matches none.
   */
  const loginMatches = async (
    given: string,
    people: ReadonlyArray<IdName>,
  ): Promise<Array<IdName & { login: string }> | undefined> => {
    const login = given.trim().toLowerCase();
    if (login === "" || /\s/.test(login)) {
      return [];
    }
    const members = new Map(people.map((person) => [person.id, person]));
    const matching = (users: ReadonlyArray<{ id: number; login: string | null }>) =>
      users.flatMap((user) => {
        const person = members.get(user.id);
        return person !== undefined && user.login?.toLowerCase() === login
          ? [{ ...person, login: user.login }]
          : [];
      });
    if ((await lookups.currentUser()).admin === true) {
      // Redmine matches name in part against logins, names and emails, so the login may sit on a later page.
      let read = 0;
      for await (const page of rm.users.list({ name: given.trim(), pageSize: 100 }).pages()) {
        const exact = page.items.find((user) => user.login.toLowerCase() === login);
        if (exact !== undefined) {
          const member = matching([exact]);
          // The user may be a member past the ones searched.
          return member.length === 0 && moreMembers ? undefined : member;
        }
        read += page.items.length;
        if (read >= MAX_MEMBERS && read < (page.total_count ?? Infinity)) {
          return undefined;
        }
      }
      return [];
    }
    if (people.length > MAX_LOGIN_LOOKUPS) {
      return undefined;
    }
    const read = await Promise.all(
      people.map(async ({ id }) => ({ id, ...(await accountOf(id)) })),
    );
    return read.some(({ login, locked }) => login === null && !locked) ? undefined : matching(read);
  };

  const status = async (given: string): Promise<Outcome> => {
    const current = issue.status;
    const allowed = issue.allowed_statuses?.flatMap(({ id, name }) =>
      id === current.id ? [] : [{ id, name }],
    );
    const statuses = (await lookups.statuses()).map(({ id, name }) => ({ id, name }));
    const picked = pickNamed(given, statuses);
    if (picked.kind !== "one") {
      return { refusal: refusalOf("status", given, picked, allowed ?? statuses) };
    }
    const { id, name } = picked.option;
    if (id === current.id) {
      return {};
    }
    if (allowed !== undefined && !allowed.some((status) => status.id === id)) {
      return { refusal: { field: "status", given, kind: "transition_not_allowed", allowed } };
    }
    return { change: { field: "status", from: value(current), to: { id, name } }, builtInId: id };
  };

  const assignee = async (given: string | number | null): Promise<Outcome> => {
    const current = issue.assigned_to;
    if (given === null) {
      return current === undefined
        ? {}
        : { change: { field: "assignee", from: value(current), to: null }, builtInId: null };
    }
    const found = await findPerson(given, "assignee", undefined);
    if ("kind" in found) {
      return { refusal: found };
    }
    const to = { id: found.id, name: found.name, login: found.login };
    return {
      picks: [found],
      ...(found.id !== current?.id && {
        change: { field: "assignee", from: current ? value(current) : null, to },
        builtInId: found.id,
      }),
    };
  };

  const customField = async (
    field: CustomFieldValue,
    wanted: string | number | ReadonlyArray<string | number> | null,
  ): Promise<Outcome> => {
    const custom_field = { id: field.id, name: field.name };
    const definition = (await read.definitions())?.find(({ id }) => id === field.id);
    const multiple = definition?.multiple ?? field.multiple ?? false;
    const texts = (wanted === null ? [] : typeof wanted === "object" ? wanted : [wanted]).filter(
      (text) => text !== "",
    );
    const about = { field: "custom_field" as const, custom_field };
    if (!multiple && texts.length > 1) {
      return { refusal: { ...about, given: texts.join(", "), kind: "not_multiple" } };
    }
    const resolved = await Promise.all(
      texts.map((text) => customValue(definition, custom_field, text)),
    );
    const refusal = resolved.find((one): one is Refusal => "kind" in one);
    if (refusal !== undefined) {
      return { refusal };
    }
    const values = resolved.flatMap((one) => ("kind" in one ? [] : [one.value]));
    const picks = resolved.flatMap((one) => ("kind" in one || !one.pick ? [] : [one.pick]));
    const before = currentValues(field);
    const ids = values.map(({ id }) => String(id));
    if (before.toSorted().join("\n") === ids.toSorted().join("\n")) {
      return { picks };
    }
    const from = await Promise.all(before.map((id) => shownValue(definition, id)));
    return {
      picks,
      change: {
        ...about,
        from: multiple ? from : (from[0] ?? null),
        to: multiple ? values : (values[0] ?? null),
      },
      custom: { id: field.id, value: multiple ? ids : (ids[0] ?? "") },
    };
  };

  const customValue = async (
    definition: CustomField | undefined,
    custom_field: IdName,
    given: string | number,
  ): Promise<{ value: FieldValue; pick?: PersonPick } | Refusal> => {
    const text = String(given);
    if (definition === undefined) {
      return { value: { id: text, name: null } };
    }
    if (definition.field_format === "user") {
      const found = await findPerson(given, "custom_field", custom_field);
      return "kind" in found
        ? found
        : {
            value: { id: String(found.id), name: found.name, login: found.login },
            pick: found,
          };
    }
    const options = await optionsOf(definition);
    if (options === undefined) {
      return { value: { id: text, name: text } };
    }
    const exact = options.find(({ id }) => id === text);
    const picked: Picked<{ id: string; name: string }> =
      exact === undefined ? pickNamed(text, options) : { kind: "one", option: exact, exact: true };
    if (picked.kind !== "one") {
      return refusalOf("custom_field", text, picked, options, custom_field);
    }
    return { value: picked.option };
  };

  const optionsOf = async (
    definition: CustomField,
  ): Promise<ReadonlyArray<{ id: string; name: string }> | undefined> => {
    if (definition.field_format === "version") {
      return (await read.versions()).map(({ id, name }) => ({ id: String(id), name }));
    }
    return definition.possible_values?.map(({ value, label }) => ({ id: value, name: label }));
  };

  const shownValue = async (
    definition: CustomField | undefined,
    id: string,
  ): Promise<FieldValue> => {
    if (definition === undefined) {
      return { id, name: null };
    }
    if (definition.field_format === "user") {
      const user = (await users()).find((person) => String(person.id) === id);
      return { id, name: user?.name ?? null };
    }
    const options = await optionsOf(definition);
    return {
      id,
      name: options === undefined ? id : (options.find((o) => o.id === id)?.name ?? null),
    };
  };

  const fields = update.custom_fields ?? {};
  const onIssue = issue.custom_fields ?? [];
  const namedBy = new Map<number, string>();
  const customFields = Object.entries(fields).map(([given, wanted]): Outcome | Promise<Outcome> => {
    const picked = pickNamed(given, onIssue);
    if (picked.kind !== "one") {
      return { refusal: refusalOf("custom_field", given, picked, onIssue) };
    }
    const { id, name } = picked.option;
    const same_as = namedBy.get(id);
    if (same_as !== undefined) {
      const custom_field = { id, name };
      return {
        refusal: { field: "custom_field", custom_field, given, kind: "duplicate", same_as },
      };
    }
    namedBy.set(id, given);
    return customField(picked.option, wanted);
  });
  const outcomes: ReadonlyArray<Outcome> = await Promise.all([
    update.status === undefined ? {} : status(update.status),
    update.tracker === undefined
      ? {}
      : named("tracker", update.tracker, issue.tracker, read.trackers),
    update.priority === undefined
      ? {}
      : named("priority", update.priority, issue.priority, () => lookups.priorities()),
    update.assignee === undefined ? {} : assignee(update.assignee),
    update.target_version === undefined
      ? {}
      : named("target_version", update.target_version, issue.fixed_version, async () =>
          (await read.versions()).filter((version) => version.status === "open"),
        ),
    update.category === undefined
      ? {}
      : named("category", update.category, issue.category, read.categories),
    ...customFields,
  ]);

  const changes: IssueChanges = {};
  for (const { change, builtInId, custom } of outcomes) {
    if (custom !== undefined) {
      (changes.custom_fields ??= []).push(custom);
    } else if (change !== undefined && builtInId !== undefined) {
      setId(changes, change.field, builtInId);
    }
  }
  const namesCustomFields = Object.keys(fields).length > 0;
  const definitions = namesCustomFields ? await read.definitions() : undefined;
  return {
    issue: { id: issue.id, subject: issue.subject, project: issue.project },
    changes,
    diff: outcomes.flatMap(({ change }) => (change === undefined ? [] : [change])),
    picks: outcomes.flatMap(({ picks = [] }) => picks),
    refusals: outcomes.flatMap(({ refusal }) => (refusal === undefined ? [] : [refusal])),
    ...(namesCustomFields && {
      custom_fields_from: definitions === undefined ? ("issue" as const) : ("definitions" as const),
    }),
    ...(moreMembers ? { more_members: true as const } : {}),
  };
}

async function named(
  field: "tracker" | "priority" | "target_version" | "category",
  given: string | null,
  current: IdName | undefined,
  options: () => Promise<ReadonlyArray<IdName>>,
): Promise<Outcome> {
  if (given === null) {
    return current === undefined
      ? {}
      : { change: { field, from: value(current), to: null }, builtInId: null };
  }
  const picked = pickNamed(given, await options());
  if (picked.kind !== "one") {
    return { refusal: refusalOf(field, given, picked, await options()) };
  }
  const { id, name } = picked.option;
  return id === current?.id
    ? {}
    : { change: { field, from: current ? value(current) : null, to: { id, name } }, builtInId: id };
}

const USER_STATUS_LOCKED = 3;

interface Account {
  readonly login: string | null;
  /** Locked, or hidden from the key, which Redmine does to locked users. */
  readonly locked: boolean;
}

type Found =
  | (IdName & { login: string | null; by: "login" | "name" | "partial" })
  | { kind: "ambiguous" | "login_unchecked"; candidates: Array<IdName> }
  | { kind: "unknown"; valid: Array<Candidate>; more?: number };

/**
 * Picks a person among `people`: one exact name or login, then the one partial match. `logins` holds the
 * members whose login is `given`, or is `undefined` when the logins were not all read.
 */
function choose(
  given: string,
  people: ReadonlyArray<IdName>,
  logins: ReadonlyArray<IdName & { login: string }> | undefined,
): Found {
  const picked = pickNamed(given, people);
  const named =
    picked.kind === "unknown" ? [] : picked.kind === "one" ? [picked.option] : picked.candidates;
  if (logins === undefined && !/\s/.test(given.trim())) {
    return { kind: "login_unchecked", candidates: named };
  }
  const listed = new Set(people.map(({ id }) => id));
  const exact = new Map<number, IdName & { login: string | null; by: "login" | "name" }>();
  if (picked.kind !== "unknown" && picked.exact) {
    for (const person of named) {
      exact.set(person.id, { ...person, login: null, by: "name" });
    }
  }
  for (const person of logins ?? []) {
    if (listed.has(person.id)) {
      exact.set(person.id, { ...person, by: exact.has(person.id) ? "name" : "login" });
    }
  }
  const [only, ...others] = exact.values();
  if (only !== undefined && others.length === 0) {
    return only;
  }
  if (only !== undefined) {
    return {
      kind: "ambiguous",
      candidates: [...exact.values()].map(({ id, name }) => ({ id, name })),
    };
  }
  if (picked.kind === "one") {
    return { ...picked.option, login: null, by: "partial" };
  }
  if (picked.kind === "ambiguous") {
    return { kind: "ambiguous", candidates: picked.candidates };
  }
  return unknownPerson(people);
}

function unknownPerson(people: ReadonlyArray<IdName>): Found & { kind: "unknown" } {
  const sorted = [...people].sort((a, b) => a.name.localeCompare(b.name));
  return {
    kind: "unknown",
    valid: sorted.slice(0, MAX_LISTED_PEOPLE).map(({ id, name }) => ({ id, name })),
    ...(sorted.length > MAX_LISTED_PEOPLE && { more: sorted.length - MAX_LISTED_PEOPLE }),
  };
}

interface Outcome {
  change?: FieldChange;
  builtInId?: number | null;
  custom?: { id: number; value: string | Array<string> };
  picks?: ReadonlyArray<PersonPick>;
  refusal?: Refusal;
}

function setId(changes: IssueChanges, field: UpdateField, id: number | null): void {
  switch (field) {
    case "assignee":
      changes.assigned_to_id = id;
      return;
    case "target_version":
      changes.fixed_version_id = id;
      return;
    case "category":
      changes.category_id = id;
      return;
    case "status":
      changes.status_id = id ?? undefined;
      return;
    case "tracker":
      changes.tracker_id = id ?? undefined;
      return;
    case "priority":
      changes.priority_id = id ?? undefined;
      return;
    case "custom_field":
      return;
  }
}

async function customFieldDefinitions(
  lookups: Lookups,
): Promise<ReadonlyArray<CustomField> | undefined> {
  if ((await lookups.currentUser()).admin !== true) {
    return undefined;
  }
  try {
    return await lookups.customFields();
  } catch (error) {
    if (RedmineError.is(error, "forbidden")) {
      return undefined;
    }
    throw error;
  }
}

function currentValues(field: CustomFieldValue): Array<string> {
  const { value } = field;
  return (value === null ? [] : typeof value === "string" ? [value] : value).filter(
    (one) => one !== "",
  );
}

function value({ id, name }: IdName): FieldValue {
  return { id, name };
}

function fullName(user: User): string {
  return `${user.firstname} ${user.lastname}`.trim();
}

export type Picked<T> =
  | { kind: "one"; option: T; exact: boolean }
  | { kind: "ambiguous"; candidates: Array<T>; exact: boolean }
  | { kind: "unknown" };

export function pickNamed<T extends { name: string }>(
  given: string,
  options: ReadonlyArray<T>,
): Picked<T> {
  const key = given.trim().toLowerCase();
  const words = nameWords(given);
  const ranked = options.flatMap((option) => {
    const rank: Rank | undefined =
      option.name.trim().toLowerCase() === key
        ? RANK.sameWords
        : nameMatch(words, nameWords(option.name));
    return rank === undefined ? [] : [{ option, rank }];
  });
  const exact = ranked.filter(({ rank }) => rank === RANK.sameWords);
  const [first] = exact;
  if (exact.length === 1 && first !== undefined) {
    return { kind: "one", option: first.option, exact: true };
  }
  if (exact.length > 1) {
    return { kind: "ambiguous", candidates: exact.map(({ option }) => option), exact: true };
  }
  const better = ranked.some(({ rank }) => rank < RANK.partial);
  const pool = ranked.filter(({ rank }) => rank < RANK.partial || !better);
  const [only] = pool;
  if (pool.length === 1 && only !== undefined) {
    return { kind: "one", option: only.option, exact: false };
  }
  if (pool.length === 0) {
    return { kind: "unknown" };
  }
  return { kind: "ambiguous", candidates: pool.map(({ option }) => option), exact: false };
}

function refusalOf(
  field: UpdateField,
  given: string,
  picked: Exclude<Picked<IdName | { id: string; name: string }>, { kind: "one" }>,
  valid: ReadonlyArray<{ id: number | string; name: string }>,
  custom_field?: IdName,
): Refusal {
  const about = { field, ...(custom_field && { custom_field }), given };
  return picked.kind === "ambiguous"
    ? { ...about, kind: "ambiguous", candidates: pairs(picked.candidates) }
    : { ...about, kind: "unknown", valid: pairs(valid) };
}

function once<T>(load: () => Promise<T>): () => Promise<T> {
  let loaded: Promise<T> | undefined;
  return () => (loaded ??= load());
}

function pairs(list: ReadonlyArray<{ id: number | string; name: string }>): Array<Candidate> {
  return list.map(({ id, name }) => ({ id, name }));
}
