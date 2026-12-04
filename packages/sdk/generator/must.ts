/** `value`, or an error that names what the generator expected to be there. */
export function must<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) {
    throw new Error(`expected ${what}`);
  }
  return value;
}

export function firstOf<T>(items: ReadonlyArray<T>): T {
  return must(items[0], "a non-empty list");
}

export function lastOf<T>(items: ReadonlyArray<T>): T {
  return must(items.at(-1), "a non-empty list");
}
