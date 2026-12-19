import { inspect } from "node:util";
import * as fc from "fast-check";
import { assert, describe, expect, test } from "vite-plus/test";
import { HIDDEN, forLog, hideKeys, redactor } from "../../src/api-keys.ts";
import { settings } from "../../../sdk/tests/properties.ts";

/**
 * Credentials of two letters, so that they often overlap each other and the text around them. A credential has no
 * character of the placeholder's brackets, as no API key or token does, so hiding one cannot form another.
 */
const credentials = fc
  .uniqueArray(fc.string({ unit: fc.constantFrom("a", "b"), minLength: 20, maxLength: 24 }), {
    minLength: 1,
    maxLength: 3,
  })
  .map((list) => list.toSorted((a, b) => b.length - a.length));

/** Credentials and a text made of them, the placeholder, and other text. */
const withText = credentials.chain((list) =>
  fc.tuple(
    fc.constant(list),
    fc
      .array(
        fc.oneof(
          fc.string({ unit: fc.constantFrom("a", "b", "c", " ", "\n"), maxLength: 30 }),
          fc.constantFrom(...list),
          fc.constant(HIDDEN),
        ),
        { maxLength: 12 },
      )
      .map((pieces) => pieces.join("")),
  ),
);

const redactorOf = (list: ReadonlyArray<string>) =>
  redactor(...list.map((credential) => ({ apiKey: credential })));

describe("hiding credentials", () => {
  test("leaves no credential in the text", async () => {
    await fc.assert(
      fc.property(withText, ([list, text]) => {
        const shown = redactorOf(list)(text);
        for (const credential of list) {
          expect(shown).not.toContain(credential);
        }
      }),
      settings(),
    );
  });

  test("lists what each placeholder stands for, in order, so the text comes back", async () => {
    await fc.assert(
      fc.property(withText, ([list, text]) => {
        const keys = hideKeys(text, list);
        assert(keys !== undefined);
        expect(keys.text).toBe(redactorOf(list)(text));
        const pieces = keys.text.split(HIDDEN);
        expect(keys.hidden).toHaveLength(pieces.length - 1);
        const back = pieces.reduce((joined, piece, n) => `${joined}${keys.hidden[n - 1]}${piece}`);
        expect(back).toBe(text);
      }),
      settings(),
    );
  });
});

describe("forLog", () => {
  test("leaves no credential in the message, stack, cause or fields of an error", async () => {
    await fc.assert(
      fc.property(withText, ([list, text]) => {
        const cause = new Error(`cause ${text}`);
        const error = Object.assign(new Error(text, { cause }), {
          note: text,
          nested: { deeper: [text] },
        });
        const logged = inspect(forLog(error, redactorOf(list)), {
          depth: Infinity,
          showHidden: true,
          breakLength: Infinity,
          maxStringLength: Infinity,
        });
        for (const credential of list) {
          expect(logged).not.toContain(credential);
        }
      }),
      settings(),
    );
  });
});
