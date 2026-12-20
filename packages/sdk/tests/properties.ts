import * as fc from "fast-check";
import { expect } from "vite-plus/test";

const DEFAULT_RUNS = 1000;
const DEFAULT_SEED = 20_261_219;

const runs = Number(process.env.PROPERTY_RUNS ?? DEFAULT_RUNS);
const seed = process.env.PROPERTY_SEED;

interface Fewer {
  readonly runs: number;
  readonly because: string;
}

export function settings(fewer?: Fewer): fc.Parameters<unknown> {
  return {
    numRuns: Math.max(1, Math.round(((fewer?.runs ?? DEFAULT_RUNS) * runs) / DEFAULT_RUNS)),
    ...(seed === "random" ? {} : { seed: seed === undefined ? DEFAULT_SEED : Number(seed) }),
  };
}

export const longText: fc.Arbitrary<string> = fc.string({
  unit: fc.constantFrom("a", "b", " ", "\n", "\r", "\r\n", "😀", "é", '"', "\\"),
  minLength: 50,
  maxLength: 1500,
  size: "max",
});

/**
 * Counts the histories of a property that reached each state, so a property can show that its
 * generated histories reach the states its laws are about.
 */
export function reach<State extends string>(states: ReadonlyArray<State>) {
  const counts = new Map<State, number>(states.map((state) => [state, 0]));
  return {
    history(reached: Iterable<State>): void {
      for (const state of new Set(reached)) {
        counts.set(state, (counts.get(state) ?? 0) + 1);
      }
    },
    expectEvery(): void {
      const missed = [...counts].flatMap(([state, count]) => (count === 0 ? [state] : []));
      expect(missed, `histories per state: ${JSON.stringify(Object.fromEntries(counts))}`).toEqual(
        [],
      );
    },
  };
}
