import * as fc from "fast-check";

const DEFAULT_RUNS = 1000;
const DEFAULT_SEED = 20_261_219;

const runs = Number(process.env.PROPERTY_RUNS ?? DEFAULT_RUNS);
const seed = process.env.PROPERTY_SEED;

interface Fewer {
  /** The runs at the default of 1000; PROPERTY_RUNS scales it by the same factor. */
  readonly runs: number;
  readonly because: string;
}

/**
 * The settings of every `fc.assert`. `PROPERTY_RUNS` sets the number of runs, 1000 by default. `PROPERTY_SEED` sets
 * the seed, fixed by default; `random` lets fast-check pick one, which it prints with a failure.
 */
export function settings(fewer?: Fewer): fc.Parameters<unknown> {
  return {
    numRuns: Math.max(1, Math.round(((fewer?.runs ?? DEFAULT_RUNS) * runs) / DEFAULT_RUNS)),
    ...(seed === "random" ? {} : { seed: seed === undefined ? DEFAULT_SEED : Number(seed) }),
  };
}

/**
 * Text long enough to span several pages, from pieces that test the edges: line breaks of each kind, a surrogate
 * pair, a character of two UTF-8 bytes, and the characters that JSON escapes.
 */
export const longText: fc.Arbitrary<string> = fc.string({
  unit: fc.constantFrom("a", "b", " ", "\n", "\r", "\r\n", "😀", "é", '"', "\\"),
  minLength: 50,
  maxLength: 1500,
  size: "max",
});
