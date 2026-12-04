import { RedmineError } from "@redmine-ts/sdk";
import type { IdName, User } from "@redmine-ts/sdk";
import { z } from "zod";
import { BY_METHOD } from "../catalog-tools.ts";
import type { Client, ToolSpec } from "../tools.ts";
import { defineTool, invalidInput } from "./define.ts";
import { MAX_MEMBERS, MEMBER_PAGE_SIZE, membersUntilFailure } from "./lookups.ts";

export const MAX_MATCHES = 10;

const MEMBER_PAGES = MAX_MEMBERS / MEMBER_PAGE_SIZE;

const LOOKUP_CALLS = 2 * MAX_MATCHES;

export const MAX_CALLS: number = 1 + MEMBER_PAGES + LOOKUP_CALLS;

/** Redmine's User::STATUS_LOCKED. */
const LOCKED = 3;

const FOUND_AS = ["member", "author", "assignee", "watcher", "journal"] as const;
type FoundAs = (typeof FOUND_AS)[number];

const RANK = { sameWords: 0, wholeWords: 1, wordStarts: 2, partial: 3 } as const;
type Rank = (typeof RANK)[keyof typeof RANK];

const MATCH_OF: Readonly<Record<Rank, People["matches"][number]["match"]>> = {
  [RANK.sameWords]: "exact",
  [RANK.wholeWords]: "exact",
  [RANK.wordStarts]: "prefix",
  [RANK.partial]: "partial",
};

const PeopleSchema = z.object({
  matches: z
    .array(
      z.object({
        id: z.int(),
        name: z.string().describe("As Redmine shows it, in the users display format it is set to."),
        login: z
          .string()
          .nullable()
          .describe(
            "What an @login mention takes. null when there is none to read; unavailable says why.",
          ),
        match: z
          .enum(["exact", "prefix", "partial"])
          .describe(
            'How the name matched. "exact": each word of the query is a whole word of the name. "prefix": each starts one. "partial": the name as Redmine shows it is shorter than the query or has initials, such as "Ivan P." or "Ivan" for "Ivan Petrov", so it may be someone else. Partial matches come only when no other did.',
          ),
        found_as: z
          .array(z.enum(FOUND_AS))
          .describe(
            'A "member" of the project, directly or through a group, or the issue\'s "author", "assignee", a "watcher", or the user of a "journal". Without "member", the person is on the issue but not a member of its project.',
          ),
        locked: z
          .literal(true)
          .optional()
          .describe(
            "The user is locked, so a mention does not reach them. Only an admin key tells.",
          ),
      }),
    )
    .describe(
      `At most ${MAX_MATCHES}, best first: the same words, then whole words, then starts of words, then partial matches. People on the issue come before other members.`,
    ),
  more: z
    .int()
    .describe(
      `People whose names match but who were not looked up, because ${MAX_MATCHES} matches came first or, as unavailable then says, the calls ran out. Some may be groups. Pass more of the name to narrow them.`,
    ),
  unavailable: z
    .array(z.string())
    .optional()
    .describe("What could not be read, and why a login is null."),
});

type People = z.output<typeof PeopleSchema>;

export const peopleFindTool: ToolSpec = defineTool({
  name: "people_find",
  title: "Find people by name",
  description: [
    "Finds people by name and returns each one's id, name and login, which an @login mention takes.",
    "Works with any API key, unlike users_list, which needs an admin key.",
    "With project_id it searches the project's members. With issue_id it searches the members of the issue's project and the issue's author, assignee, watchers and journal users.",
    'It matches names as Redmine shows them. Words match in any order, ignoring case and accents, and a word may be the start of one: "petrov ivan" and "Iv Pet" both find Ivan Petrov. Groups the key may see are left out.',
    'A "partial" match, such as "Ivan P." for "Ivan Petrov", may be someone else, and comes only when nothing matched better.',
    `Returns the best ${MAX_MATCHES} matches with their logins.`,
    `Makes at most ${MAX_CALLS} calls: the issue, ${MEMBER_PAGES} pages of members, and ${LOOKUP_CALLS} lookups of matches, best first: users_get, then groups_get for a watcher or assignee that users_get does not find. By default the SDK retries each call up to twice.`,
    "Returns {matches, more, unavailable}.",
  ].join(" "),
  input: z.strictObject({
    name: z
      .string()
      .min(1)
      .max(200)
      .describe(
        'A name or part of one, such as "Ivan Petrov", "petrov ivan" or "Iv". Where Redmine shows people by login, pass a login. Where it runs the last and first name together, pass the last name.',
      ),
    project_id: z
      .union([z.int().positive(), z.string().min(1)])
      .optional()
      .describe(
        'Search this project\'s members: its id or identifier, such as 3 or "web". Pass this or issue_id.',
      ),
    issue_id: z
      .int()
      .positive()
      .optional()
      .describe("Search this issue's people and its project's members. Pass this or project_id."),
  }),
  output: PeopleSchema,
  ...BY_METHOD.GET,
  run: async (rm, { name, project_id, issue_id }) => ({
    structured: await findPeople(rm, name, project_id, issue_id),
  }),
});

interface Person {
  id: number;
  name: string;
  found_as: Set<FoundAs>;
}

async function findPeople(
  rm: Client,
  name: string,
  project_id: number | string | undefined,
  issue_id: number | undefined,
): Promise<People> {
  if ((project_id === undefined) === (issue_id === undefined)) {
    throw invalidInput("pass project_id or issue_id, one of them");
  }
  const query = nameWords(name);
  if (query.length === 0) {
    throw invalidInput(`name "${name}" has no letter or digit to match`);
  }
  const people = new Map<number, Person>();
  const groups = new Set<number>();
  const unavailable: Array<string> = [];
  const add = (ref: IdName | undefined, as: FoundAs): void => {
    if (ref === undefined) {
      return;
    }
    const person = people.get(ref.id) ?? { id: ref.id, name: ref.name, found_as: new Set() };
    person.found_as.add(as);
    people.set(ref.id, person);
  };
  const readMembers = async (project: number | string): Promise<void> => {
    const { members, more, failure } = await membersUntilFailure(rm, project);
    if (failure !== undefined) {
      if (members.length === 0 && issue_id === undefined) {
        throw failure;
      }
      unavailable.push(
        members.length === 0
          ? `members: ${failure.message}`
          : `members: only the first ${members.length} were searched, because the page after them failed: ${failure.message}`,
      );
    } else if (more) {
      unavailable.push(
        `members: only the first ${MAX_MEMBERS} were searched; memberships_list pages through all of them`,
      );
    }
    for (const { user, group } of members) {
      add(user, "member");
      if (group !== undefined) {
        groups.add(group.id);
      }
    }
  };

  if (issue_id !== undefined) {
    const issue = await rm.issues.get({ issue_id, include: ["watchers", "journals"] });
    add(issue.author, "author");
    add(issue.assigned_to, "assignee");
    for (const watcher of issue.watchers ?? []) {
      add(watcher, "watcher");
    }
    for (const journal of issue.journals ?? []) {
      add(journal.user, "journal");
    }
    if (issue.watchers === undefined) {
      unavailable.push("watchers: this key's user may not view the issue's watchers");
    }
    if (issue.project !== undefined) {
      await readMembers(issue.project.id);
    }
  } else if (project_id !== undefined) {
    await readMembers(project_id);
  }
  for (const id of groups) {
    people.delete(id);
  }

  const memberOnly = (person: Person): number =>
    person.found_as.size === 1 && person.found_as.has("member") ? 1 : 0;
  const ranked = [...people.values()]
    .flatMap((person) => {
      const rank = nameMatch(query, nameWords(person.name));
      return rank === undefined ? [] : [{ person, rank }];
    })
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        memberOnly(a.person) - memberOnly(b.person) ||
        a.person.name.localeCompare(b.person.name) ||
        a.person.id - b.person.id,
    );
  const { shown, left } = await lookUpBest(rm, ranked);

  const hidden: Array<number> = [];
  const matches = shown.map(({ person, rank, user }): People["matches"][number] => {
    const match = {
      id: person.id,
      name: person.name,
      login: null,
      match: MATCH_OF[rank],
      found_as: FOUND_AS.filter((as) => person.found_as.has(as)),
    };
    if (user === "hidden") {
      hidden.push(person.id);
      return match;
    }
    if (user instanceof RedmineError) {
      unavailable.push(`login of ${person.id}: ${user.message}`);
      return match;
    }
    if (user.login === "") {
      unavailable.push(
        `login of ${person.id}: none, because this is the Anonymous user, which Redmine shows in place of a deleted user. No mention reaches it.`,
      );
      return match;
    }
    return {
      ...match,
      login: user.login,
      ...(user.status === LOCKED ? { locked: true as const } : {}),
    };
  });
  if (hidden.length > 0) {
    unavailable.push(
      `login of ${hidden.join(", ")}: users_get answered 404. To a key that is not an admin's, Redmine hides locked users, the Anonymous user that takes the place of deleted users, and, depending on the key's roles, users and groups outside the projects it can see. A mention from this key would not reach them either.`,
    );
  }
  if (left > 0 && shown.length < MAX_MATCHES) {
    unavailable.push(
      `more: ${left} were not looked up, because people_find makes at most ${MAX_CALLS} calls and each watcher or assignee that users_get does not find takes two. Some of them may be groups. With project_id it searches the project's members alone, without the issue's watchers and assignee.`,
    );
  }
  return {
    matches,
    more: left,
    ...(unavailable.length === 0 ? {} : { unavailable }),
  };
}

interface Candidate {
  person: Person;
  rank: Rank;
}

async function lookUpBest(
  rm: Client,
  ranked: ReadonlyArray<Candidate>,
): Promise<{ shown: Array<Candidate & { user: Exclude<Found, "group"> }>; left: number }> {
  const shown: Array<Candidate & { user: Exclude<Found, "group"> }> = [];
  const userAbovePartial = (): boolean => shown.some(({ rank }) => rank < RANK.partial);
  let next = 0;
  let calls = 0;
  while (shown.length < MAX_MATCHES && next < ranked.length) {
    const partial = ranked[next]?.rank === RANK.partial;
    if (partial && userAbovePartial()) {
      break;
    }
    const wave: Array<Candidate> = [];
    let cost = calls;
    for (const candidate of ranked.slice(next, next + MAX_MATCHES - shown.length)) {
      cost += mayBeGroup(candidate.person) ? 2 : 1;
      if ((candidate.rank === RANK.partial && !partial) || cost > LOOKUP_CALLS) {
        break;
      }
      wave.push(candidate);
    }
    if (wave.length === 0) {
      break;
    }
    next += wave.length;
    const found = await Promise.all(
      wave.map(async (candidate) => ({
        candidate,
        user: await lookUp(rm, candidate.person, () => calls++),
      })),
    );
    for (const { candidate, user } of found) {
      if (user !== "group") {
        shown.push({ ...candidate, user });
      }
    }
  }
  const left = ranked
    .slice(next)
    .filter(({ rank }) => rank < RANK.partial || !userAbovePartial()).length;
  return { shown, left };
}

/**
 * An issue's author and journal users are always users, and a membership names a group as one, so
 * only a watcher or the assignee may be a group.
 */
function mayBeGroup(person: Person): boolean {
  return [...person.found_as].every((as) => as === "assignee" || as === "watcher");
}

type Found = User | "group" | "hidden" | RedmineError;

/** users_get for a person, which answers 404 for a group, then groups_get if they may be one. */
async function lookUp(rm: Client, person: Person, call: () => void): Promise<Found> {
  try {
    call();
    return await rm.users.get({ user_id: person.id });
  } catch (error) {
    if (!(error instanceof RedmineError)) {
      throw error;
    }
    if (!RedmineError.is(error, "not_found")) {
      return error;
    }
  }
  if (!mayBeGroup(person)) {
    return "hidden";
  }
  try {
    call();
    await rm.groups.get({ group_id: person.id });
    return "group";
  } catch (error) {
    if (!(error instanceof RedmineError)) {
      throw error;
    }
    return RedmineError.is(error, "not_found") ? "hidden" : error;
  }
}

/** Letters that NFKD leaves whole, by the Latin letters they are spelled with. */
const FOLDS = new Map([
  ["ł", "l"],
  ["ø", "o"],
  ["ß", "ss"],
  ["ı", "i"],
  ["đ", "d"],
  ["ð", "d"],
  ["ħ", "h"],
  ["æ", "ae"],
  ["œ", "oe"],
  ["þ", "th"],
]);

export function nameWords(text: string): Array<string> {
  return (
    text
      // NFKD turns ´ into a space and an accent, so it becomes an apostrophe first.
      .replaceAll("´", "'")
      .normalize("NFKD")
      .replaceAll(/\p{M}/gu, "")
      .toLowerCase()
      .replaceAll(/[łøßıđðħæœþ]/gu, (letter) => FOLDS.get(letter) ?? letter)
      .replaceAll(/['‘’ʼ`]/gu, "")
      .split(/[^\p{L}\p{N}]+/u)
      .filter((word) => word !== "")
  );
}

export function nameMatch(
  query: ReadonlyArray<string>,
  name: ReadonlyArray<string>,
): Rank | undefined {
  if (query.length === 0 || name.length === 0) {
    return undefined;
  }
  if (eachTakesADifferent(query, name, same)) {
    return query.length === name.length ? RANK.sameWords : RANK.wholeWords;
  }
  if (eachTakesADifferent(query, name, starts)) {
    return RANK.wordStarts;
  }
  if (!name.some((word) => word.length > 1)) {
    return undefined;
  }
  if (eachTakesADifferent(name, query, initial)) {
    return RANK.partial;
  }
  if (name.length === query.length && eachTakesADifferent(name, query, either)) {
    return RANK.partial;
  }
  return undefined;
}

function same(a: string, b: string): boolean {
  return a === b;
}

function starts(a: string, b: string): boolean {
  return b.startsWith(a);
}

function initial(b: string, a: string): boolean {
  return b === a || (b.length === 1 && a.startsWith(b));
}

function either(b: string, a: string): boolean {
  return initial(b, a) || b.startsWith(a);
}

function eachTakesADifferent(
  from: ReadonlyArray<string>,
  to: ReadonlyArray<string>,
  fits: (a: string, b: string) => boolean,
): boolean {
  if (from.length > to.length) {
    return false;
  }
  const holder: Array<string | undefined> = [];
  const take = (word: string, tried: Set<number>): boolean => {
    for (const [j, target] of to.entries()) {
      if (tried.has(j) || !fits(word, target)) {
        continue;
      }
      tried.add(j);
      const held = holder[j];
      if (held === undefined || take(held, tried)) {
        holder[j] = word;
        return true;
      }
    }
    return false;
  };
  return from.every((word) => take(word, new Set()));
}
