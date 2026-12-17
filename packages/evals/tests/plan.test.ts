import { describe, expect, it } from "vite-plus/test";
import { planRuns } from "../src/plan.ts";

describe("planRuns", () => {
  it("alternates the arms run by run and skips graded runs", () => {
    // Arm 0 already has runs 0 and 1 of both tasks.
    const plan = planRuns(2, ["a", "b"], 3, (arm, _task, run) => arm === 0 && run < 2);
    expect(plan.map((s) => `${s.arm}${s.task}${s.run}`)).toEqual([
      "0a2",
      "1a0",
      "0b2",
      "1b0",
      "1a1",
      "1b1",
      "1a2",
      "1b2",
    ]);
  });

  it("plans nothing when every run is graded", () => {
    expect(planRuns(1, ["a"], 2, () => true)).toEqual([]);
  });
});
