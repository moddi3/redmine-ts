class StoreError extends Error {}

export const proxiedStoreError = (marker: string): Error =>
  new Proxy(new StoreError(`store failed for ${marker}`), {
    ownKeys() {
      throw new Error(`no keys for ${marker}`);
    },
  });

/** Errors that forLog must copy bounded and quickly, each with what the copy shows in its place. */
export const makeErrorsToCopy = (marker: string) =>
  ({
    "a cause chain of 10,000 errors": {
      make: () => {
        let error = new Error(`root for ${marker}`);
        for (let level = 0; level < 10_000; level++) {
          error = new Error(`level ${level} for ${marker}`, { cause: error });
        }
        return error;
      },
      shows: "[left out: errors nested more than 4 deep]",
    },
    "a field nested 10,000 objects deep": {
      make: () => {
        const levels = 10_000;
        const nested: unknown = JSON.parse(
          `${'{"nested":'.repeat(levels)}{"key":"${marker}"}${"}".repeat(levels)}`,
        );
        return Object.assign(new Error("deep"), { nested });
      },
      shows: "[left out: fields nested more than 4 deep]",
    },
    "an array of 50,000 small objects": {
      make: () =>
        Object.assign(new Error("many"), {
          rows: Array.from({ length: 50_000 }, (_, row) => ({ row, key: marker })),
        }),
      shows: "[left out: 49950 more entries]",
    },
    "a tree of 125,000 small objects, 50 wide": {
      make: () => {
        const wide = <T>(item: () => T) => Array.from({ length: 50 }, item);
        return Object.assign(new Error("wide"), {
          tree: wide(() => wide(() => wide(() => ({ key: marker })))),
        });
      },
      shows: "[left out: more than 1000 objects]",
    },
    "a Uint8Array of 1 MiB": {
      make: () => Object.assign(new Error("bytes"), { body: new Uint8Array(1024 * 1024) }),
      shows: "[binary data of 1048576 bytes]",
    },
    "an enumerable getter that throws": {
      make: () =>
        Object.defineProperty(new Error("store failed"), "row", {
          enumerable: true,
          get() {
            throw new Error(`no row for ${marker}`);
          },
        }),
      shows: "Error: store failed",
    },
  }) satisfies Record<string, { make: () => Error; shows: string }>;
