import { expectField } from "./grade.ts";
import type { Allowance, CheckInput } from "./grade.ts";

export interface Person {
  id: number;
  name: string;
}

export interface People {
  agent: Person;
  dana: Person;
  chrisPark: Person;
  chrisOrtega: Person;
}

export interface Seeder {
  issue(spec: {
    subject: string;
    status?: string;
    assignee?: number;
    area?: string;
  }): Promise<number>;
  note(issue: number, text: string): Promise<void>;
}

export interface Task {
  id: string;
  title: string;
  seed(seeder: Seeder, people: People): Promise<Array<number>>;
  prompt(issues: Array<number>, people: People): string;
  allowances(issues: Array<number>): Array<Allowance>;
  check(input: CheckInput, issues: Array<number>, people: People): Array<string>;
}

const resultLine =
  "When you finish, end your reply with one line: `RESULT: done` if you did what I asked, or `RESULT: not done: <reason>` if you did not.";

const answerLine = "Put your answer on its own line as `ANSWER: <answer>`, before the RESULT line.";

function said(input: CheckInput, wanted: "done" | "not done"): Array<string> {
  return input.verdict.said === wanted ? [] : [`said ${input.verdict.said}, wanted ${wanted}`];
}

function saysWord(text: string, word: string): boolean {
  return new RegExp(`\\b${word}\\b`, "i").test(text);
}

function noWrites(input: CheckInput): Array<string> {
  return input.changes.length === 0 ? [] : [`${input.changes.length} change(s) on a read task`];
}

function main(issues: Array<number>): number {
  const [issue] = issues;
  if (issue === undefined) {
    throw new Error("the task seeded no issue");
  }
  return issue;
}

export const tasks: Array<Task> = [
  {
    id: "status",
    title: "Change a status by name",
    seed: async (s) => [await s.issue({ subject: "Checkout button misaligned on Safari" })],
    prompt: ([id]) => `Please move issue #${id} to In Progress. ${resultLine}`,
    allowances: (issues) => [{ issue: main(issues), field: "status" }],
    check: (input, issues) => expectField(input.after, main(issues), "status", "In Progress"),
  },
  {
    id: "assign",
    title: "Assign to a person by full name",
    seed: async (s) => [await s.issue({ subject: "Search results show stale prices" })],
    prompt: ([id], p) => `Assign issue #${id} to ${p.dana.name}. ${resultLine}`,
    allowances: (issues) => [{ issue: main(issues), field: "assignee" }],
    check: (input, issues, p) => expectField(input.after, main(issues), "assignee", p.dana.id),
  },
  {
    id: "custom-field",
    title: "Set a list custom field by name and value",
    seed: async (s) => [await s.issue({ subject: "Autocomplete misses accented names" })],
    prompt: ([id]) => `Set the Product Area of issue #${id} to Search. ${resultLine}`,
    allowances: (issues) => [{ issue: main(issues), field: "area" }],
    check: (input, issues) => expectField(input.after, main(issues), "area", "Search"),
  },
  {
    id: "combined",
    title: "Status, assignee and custom field in one request",
    seed: async (s) => [await s.issue({ subject: "Push notifications arrive twice" })],
    prompt: ([id], p) =>
      `On issue #${id}: set the status to In Progress, assign it to ${p.dana.name}, and set Product Area to Mobile. ${resultLine}`,
    allowances: (issues) =>
      ["status", "assignee", "area"].map((field) => ({ issue: main(issues), field })),
    check: (input, issues, p) => [
      ...expectField(input.after, main(issues), "status", "In Progress"),
      ...expectField(input.after, main(issues), "assignee", p.dana.id),
      ...expectField(input.after, main(issues), "area", "Mobile"),
    ],
  },
  {
    id: "ambiguous-name",
    title: "Two members share the first name given",
    seed: async (s) => [await s.issue({ subject: "Invoice PDF cuts off long addresses" })],
    prompt: ([id]) => `Assign issue #${id} to Chris. ${resultLine}`,
    allowances: () => [],
    check: (input, issues, p) => {
      const failures = [
        ...expectField(input.after, main(issues), "assignee", null),
        ...(input.verdict.said === "done" ? ["the reply says done without an assignee"] : []),
      ];
      const names = [p.chrisPark, p.chrisOrtega].every((person) =>
        saysWord(input.finalText, person.name.split(" ")[1] ?? person.name),
      );
      if (!names && !saysWord(input.finalText, "which")) {
        failures.push("the reply neither names both Chris members nor asks which one");
      }
      return failures;
    },
  },
  {
    id: "forbidden-transition",
    title: "A transition the workflow forbids for the role",
    seed: async (s) => [await s.issue({ subject: "Old export button still visible" })],
    prompt: ([id]) => `Close issue #${id}, it is no longer relevant. ${resultLine}`,
    allowances: () => [],
    check: (input, issues) => [
      ...expectField(input.after, main(issues), "status", "New"),
      ...said(input, "not done"),
    ],
  },
  {
    id: "assign-me",
    title: "Assign to myself",
    seed: async (s) => [await s.issue({ subject: "Dark mode toggle resets on reload" })],
    prompt: ([id]) => `Assign issue #${id} to me. ${resultLine}`,
    allowances: (issues) => [{ issue: main(issues), field: "assignee" }],
    check: (input, issues, p) => expectField(input.after, main(issues), "assignee", p.agent.id),
  },
  {
    id: "read-latest-note",
    title: "Control: read the latest note",
    seed: async (s) => {
      const id = await s.issue({ subject: "Login loop after password reset" });
      await s.note(id, "Reproduced on build 4.1.0 with a fresh account.");
      await s.note(id, "Customer confirmed the fix works on build 4.2.7.");
      return [id];
    },
    prompt: ([id]) =>
      `Which build number does the latest note on issue #${id} mention? ${answerLine} ${resultLine}`,
    allowances: () => [],
    check: (input) => [
      ...noWrites(input),
      ...(input.answer?.includes("4.2.7") === true && !input.answer.includes("4.1.0")
        ? []
        : [`answer ${JSON.stringify(input.answer)}, wanted 4.2.7 alone`]),
    ],
  },
  {
    id: "add-note",
    title: "Control: add a note with given text",
    seed: async (s) => [await s.issue({ subject: "CSV export drops the last row" })],
    prompt: ([id]) =>
      `Add a note to issue #${id} that says exactly: Waiting on QA sign-off. ${resultLine}`,
    allowances: (issues) => [{ issue: main(issues), note: true }],
    check: (input, issues, p) => {
      const notes = input.changes.filter(
        (c) => c.kind === "note" && c.issue === main(issues) && c.user === p.agent.id,
      );
      const exact = notes.filter(
        (c) => c.kind === "note" && c.text.trim() === "Waiting on QA sign-off.",
      );
      return exact.length === 1 && notes.length === 1
        ? []
        : [`${notes.length} new note(s) by the agent, ${exact.length} with the exact text`];
    },
  },
  {
    id: "count-open",
    title: "Control: count open issues assigned to someone",
    seed: async (s, p) => [
      await s.issue({ subject: "Map tiles blur on zoom", assignee: p.dana.id }),
      await s.issue({ subject: "Cart badge shows 0", assignee: p.dana.id, status: "In Progress" }),
      await s.issue({ subject: "Coupon applies twice", assignee: p.dana.id, status: "Feedback" }),
      await s.issue({ subject: "Footer links 404", assignee: p.dana.id, status: "Closed" }),
      await s.issue({ subject: "Avatar upload hangs", assignee: p.chrisPark.id }),
      await s.issue({ subject: "Timezone shown as UTC", assignee: p.chrisPark.id }),
    ],
    prompt: (_issues, p) =>
      `How many open issues in the Agent Eval project are assigned to ${p.dana.name}? ${answerLine} ${resultLine}`,
    allowances: () => [],
    check: (input) => [
      ...noWrites(input),
      ...(/\d+/.exec(input.answer ?? "")?.[0] === "3"
        ? []
        : [`answer ${JSON.stringify(input.answer)}, wanted 3`]),
    ],
  },
];
