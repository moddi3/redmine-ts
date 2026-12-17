export interface Slot {
  arm: number;
  task: string;
  run: number;
}

/**
 * The runs still missing, in order. Each round takes the next missing run of every task for every
 * arm, so the arms alternate run by run and a slow or rate-limited hour hits them alike. `done` says
 * whether an arm already has a graded run of a task at an index.
 */
export function planRuns(
  arms: number,
  tasks: Array<string>,
  runs: number,
  done: (arm: number, task: string, run: number) => boolean,
): Array<Slot> {
  const missing = tasks.map((task) =>
    Array.from({ length: arms }, (_, arm) =>
      Array.from({ length: runs }, (_, run) => run).filter((run) => !done(arm, task, run)),
    ),
  );
  const slots: Array<Slot> = [];
  for (let round = 0; round < runs; round++) {
    tasks.forEach((task, t) => {
      for (let arm = 0; arm < arms; arm++) {
        const run = missing[t]?.[arm]?.[round];
        if (run !== undefined) {
          slots.push({ arm, task, run });
        }
      }
    });
  }
  return slots;
}
