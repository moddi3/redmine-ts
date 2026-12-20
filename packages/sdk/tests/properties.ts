import * as fc from "fast-check";
import { expect } from "vite-plus/test";

const DEFAULT_RUNS = 1000;
const DEFAULT_SEED = 20_261_219;
const UNIT_TIMEOUT_MS = 20_000;

const runs = Number(process.env.PROPERTY_RUNS ?? DEFAULT_RUNS);
const seed =
  process.env.PROPERTY_SEED === "random"
    ? Math.floor(Math.random() * 2 ** 31)
    : Number(process.env.PROPERTY_SEED ?? DEFAULT_SEED);

/**
 * The unit projects' time limit, raised by as much as PROPERTY_RUNS raises the runs, so a test gets
 * the same time per run. Undefined leaves the project's limit.
 */
export const timeout: number | undefined =
  runs > DEFAULT_RUNS ? (UNIT_TIMEOUT_MS * runs) / DEFAULT_RUNS : undefined;

interface Fewer {
  readonly runs: number;
  readonly because: string;
}

export function settings(fewer?: Fewer): fc.Parameters<unknown> {
  return {
    numRuns: Math.max(1, Math.round(((fewer?.runs ?? DEFAULT_RUNS) * runs) / DEFAULT_RUNS)),
    seed,
  };
}

export const longText: fc.Arbitrary<string> = fc.string({
  unit: fc.constantFrom("a", "b", " ", "\n", "\r", "\r\n", "😀", "é", '"', "\\"),
  minLength: 50,
  maxLength: 1500,
  size: "max",
});

export function reach<State extends string>(states: ReadonlyArray<State>) {
  const counts = new Map<State, number>(states.map((state) => [state, 0]));
  return {
    history(reached: Iterable<State>): void {
      for (const state of new Set(reached)) {
        counts.set(state, (counts.get(state) ?? 0) + 1);
      }
    },
    /**
     * Skipped below the default runs: the states are tuned to show up at the default, and fewer runs
     * miss some with no bug.
     */
    expectEvery(): void {
      if (runs < DEFAULT_RUNS) {
        return;
      }
      const missed = [...counts].flatMap(([state, count]) => (count === 0 ? [state] : []));
      expect(
        missed,
        `histories per state: ${JSON.stringify(Object.fromEntries(counts))}. Rerun with PROPERTY_SEED=${seed} PROPERTY_RUNS=${runs}`,
      ).toEqual([]);
    },
  };
}
