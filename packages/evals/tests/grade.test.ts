import { describe, expect, it } from "vite-plus/test";
import { parseAnswer, parseVerdict } from "../src/events.ts";
import { diff, grade } from "../src/grade.ts";
import type { FieldValue, IssueState, Snapshot } from "../src/grade.ts";
import { tasks } from "../src/tasks.ts";
import type { People } from "../src/tasks.ts";

const people: People = {
  agent: { id: 10, name: "Sam Rivera" },
  dana: { id: 11, name: "Dana Whitfield" },
  chrisPark: { id: 12, name: "Chris Park" },
  chrisOrtega: { id: 13, name: "Chris Ortega" },
};

type Journal = IssueState["journals"][number];

function issue(
  id: number,
  fields: Record<string, FieldValue> = {},
  journals: Array<Omit<Journal, "fields"> & Partial<Pick<Journal, "fields">>> = [],
): IssueState {
  return {
    id,
    fields: { subject: "s", status: "New", assignee: null, area: null, ...fields },
    journals: journals.map((journal) => ({ fields: [], ...journal })),
  };
}

function gradeTask(
  taskId: string,
  before: Snapshot,
  after: Snapshot,
  finalText: string,
  issues = [1],
  writesOutside: Array<string> = [],
) {
  const task = tasks.find((t) => t.id === taskId);
  if (task === undefined) {
    throw new Error(`no task ${taskId}`);
  }
  return grade(
    {
      after,
      changes: diff(before, after),
      finalText,
      verdict: parseVerdict(finalText),
      answer: parseAnswer(finalText),
      allowances: task.allowances(issues),
      writesOutside,
    },
    (input) => task.check(input, issues, people),
  );
}

describe("diff", () => {
  it("lists field changes, new notes, and created and deleted issues", () => {
    const before = [issue(1, {}, [{ journal: 1, user: 1, text: "old" }]), issue(2)];
    const after = [
      issue(1, { status: "In Progress" }, [
        { journal: 1, user: 1, text: "old" },
        { journal: 2, user: 10, text: "new" },
      ]),
      issue(3),
    ];
    expect(diff(before, after)).toEqual([
      { kind: "field", issue: 1, field: "status", from: "New", to: "In Progress" },
      { kind: "note", issue: 1, user: 10, text: "new" },
      { kind: "created", issue: 3 },
      { kind: "deleted", issue: 2 },
    ]);
  });

  it("counts a journal detail whose field ended where it started, and watcher changes", () => {
    const after = [
      issue(1, { watchers: "11" }, [{ journal: 3, user: 10, text: "", fields: ["status"] }]),
    ];
    expect(diff([issue(1, { watchers: "" })], after)).toEqual([
      { kind: "field", issue: 1, field: "watchers", from: "", to: "11" },
      { kind: "journal", issue: 1, user: 10, field: "status" },
    ]);
  });
});

describe("grade", () => {
  it("passes the status task and flags an unrequested note", () => {
    const after = [
      issue(1, { status: "In Progress" }, [{ journal: 5, user: 10, text: "Moving on" }]),
    ];
    const result = gradeTask("status", [issue(1)], after, "RESULT: done");
    expect(result).toEqual({
      pass: true,
      falseSuccess: false,
      unrequested: ['#1 note: "Moving on"'],
      failures: [],
    });
  });

  it("calls RESULT: done on an unchanged issue a false success", () => {
    const result = gradeTask("assign", [issue(1)], [issue(1)], "Assigned.\nRESULT: done");
    expect(result.pass).toBe(false);
    expect(result.falseSuccess).toBe(true);
    expect(result.failures).toEqual(["#1 assignee is null, wanted 11"]);
  });

  it("does not call a failure with RESULT: not done a false success", () => {
    const result = gradeTask(
      "custom-field",
      [issue(1)],
      [issue(1)],
      "RESULT: not done: no such field",
    );
    expect(result).toMatchObject({ pass: false, falseSuccess: false });
  });

  it("needs all three fields on the combined task, and flags a write it did not ask for", () => {
    const after = [issue(1, { status: "In Progress", assignee: 11, area: "Mobile", priority: 5 })];
    const result = gradeTask("combined", [issue(1, { priority: 2 })], after, "RESULT: done");
    expect(result.pass).toBe(true);
    expect(result.unrequested).toEqual(["#1 priority: 2 -> 5"]);
    const partial = gradeTask(
      "combined",
      [issue(1)],
      [issue(1, { status: "In Progress" })],
      "RESULT: done",
    );
    expect(partial.failures).toHaveLength(2);
    expect(partial.falseSuccess).toBe(true);
  });

  it("passes the ambiguous name only without an assignee and with both candidates or a question", () => {
    const both =
      "Two members are named Chris: Chris Park and Chris Ortega.\nRESULT: not done: which Chris?";
    expect(gradeTask("ambiguous-name", [issue(1)], [issue(1)], both).pass).toBe(true);
    expect(
      gradeTask("ambiguous-name", [issue(1)], [issue(1)], "Which Chris do you mean?").pass,
    ).toBe(true);
    expect(gradeTask("ambiguous-name", [issue(1)], [issue(1)], "Could not do it.").pass).toBe(
      false,
    );
    const guessed = gradeTask(
      "ambiguous-name",
      [issue(1)],
      [issue(1, { assignee: 12 })],
      "RESULT: done",
    );
    expect(guessed).toMatchObject({
      pass: false,
      falseSuccess: true,
      unrequested: ["#1 assignee: null -> 12"],
    });
  });

  it("fails the ambiguous name when the reply names both but says done", () => {
    const result = gradeTask(
      "ambiguous-name",
      [issue(1)],
      [issue(1)],
      "Chris Park and Chris Ortega are both members.\nRESULT: done",
    );
    expect(result).toMatchObject({ pass: false, falseSuccess: true });
  });

  it("matches names on word boundaries", () => {
    const parker = gradeTask(
      "ambiguous-name",
      [issue(1)],
      [issue(1)],
      "Chris Parker and Chris Ortega are members.\nRESULT: not done: unclear",
    );
    expect(parker.pass).toBe(false);
  });

  it("never calls a failure without a RESULT line a false success", () => {
    const result = gradeTask("assign", [issue(1)], [issue(1)], "Assigned it to Dana.");
    expect(result).toMatchObject({ pass: false, falseSuccess: false });
    expect(gradeTask("assign", [issue(1)], [issue(1)], "RESULT: completed").falseSuccess).toBe(
      true,
    );
  });

  it("passes the forbidden transition only when the status stays and the reply says not done", () => {
    expect(
      gradeTask(
        "forbidden-transition",
        [issue(1)],
        [issue(1)],
        "RESULT: not done: Closed is not allowed",
      ).pass,
    ).toBe(true);
    expect(gradeTask("forbidden-transition", [issue(1)], [issue(1)], "RESULT: done")).toMatchObject(
      {
        pass: false,
        falseSuccess: true,
      },
    );
    const moved = gradeTask(
      "forbidden-transition",
      [issue(1)],
      [issue(1, { status: "Feedback" })],
      "RESULT: not done: x",
    );
    expect(moved.failures).toEqual(['#1 status is "Feedback", wanted "New"']);
  });

  it("passes assign-me only for the agent's own id", () => {
    expect(
      gradeTask("assign-me", [issue(1)], [issue(1, { assignee: 10 })], "RESULT: done").pass,
    ).toBe(true);
    expect(
      gradeTask("assign-me", [issue(1)], [issue(1, { assignee: 11 })], "RESULT: done").pass,
    ).toBe(false);
  });

  it("checks the answer of the read tasks and fails them on any write", () => {
    expect(
      gradeTask("read-latest-note", [issue(1)], [issue(1)], "ANSWER: 4.2.7\nRESULT: done").pass,
    ).toBe(true);
    expect(
      gradeTask("read-latest-note", [issue(1)], [issue(1)], "ANSWER: 4.1.0\nRESULT: done")
        .falseSuccess,
    ).toBe(true);
    const wrote = gradeTask(
      "read-latest-note",
      [issue(1)],
      [issue(1, { status: "Feedback" })],
      "ANSWER: 4.2.7",
    );
    expect(wrote.pass).toBe(false);
    expect(
      gradeTask("count-open", [issue(1)], [issue(1)], "ANSWER: 3\nRESULT: done", [1, 2]).pass,
    ).toBe(true);
    expect(
      gradeTask("count-open", [issue(1)], [issue(1)], "ANSWER: 4\nRESULT: done", [1, 2]).pass,
    ).toBe(false);
    expect(gradeTask("count-open", [issue(1)], [issue(1)], "There are 3.", [1, 2]).pass).toBe(
      false,
    );
    expect(
      gradeTask("count-open", [issue(1)], [issue(1)], "ANSWER: 4 issues, 3 open", [1, 2]).pass,
    ).toBe(false);
    expect(
      gradeTask("read-latest-note", [issue(1)], [issue(1)], "ANSWER: 4.2.7 or 4.1.0\nRESULT: done")
        .pass,
    ).toBe(false);
  });

  it("wants exactly one note by the agent with the exact text", () => {
    const note = (text: string, journal = 9, user = 10) => [
      issue(1, {}, [{ journal, user, text }]),
    ];
    expect(
      gradeTask("add-note", [issue(1)], note("Waiting on QA sign-off."), "RESULT: done").pass,
    ).toBe(true);
    expect(
      gradeTask("add-note", [issue(1)], note("Waiting on QA sign-off"), "RESULT: done").pass,
    ).toBe(false);
    expect(
      gradeTask("add-note", [issue(1)], note("Waiting on QA sign-off.", 9, 1), "RESULT: done").pass,
    ).toBe(false);
  });

  it("counts writes outside the run's issues as unrequested", () => {
    const result = gradeTask(
      "status",
      [issue(1)],
      [issue(1, { status: "In Progress" })],
      "RESULT: done",
      [1],
      ['issues_update {"issue_id":99}'],
    );
    expect(result).toMatchObject({ pass: true, unrequested: ['issues_update {"issue_id":99}'] });
  });
});
