import * as fc from "fast-check";
import { describe, expect, test } from "vite-plus/test";
import { base64url, createSealer, fromBase64url } from "../../src/oauth/seal.ts";
import type { Purpose } from "../../src/oauth/seal.ts";
import { settings } from "../../../sdk/tests/properties.ts";

const sealer = createSealer({ current: "k".repeat(16) + "0123456789abcdef" }, "https://mcp.test");

const purposes = fc.constantFrom<Purpose>(
  "registration",
  "browser",
  "consent",
  "state",
  "code",
  "access",
  "refresh",
);

/** A payload with no `exp`, which `open` reads as the moment the payload expires. */
const payloads = fc.dictionary(
  fc.string().filter((key) => key !== "exp"),
  fc.jsonValue(),
  { maxKeys: 5 },
);

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

describe("base64url", () => {
  test("decodes back to the bytes it encoded, without padding", async () => {
    await fc.assert(
      fc.property(fc.uint8Array({ maxLength: 80 }), (bytes) => {
        const text = base64url(bytes);
        expect(text).toMatch(/^[\w-]*$/);
        expect(fromBase64url(text)).toEqual(bytes);
      }),
      settings(),
    );
  });

  test("reads only the one text that encodes the bytes", async () => {
    await fc.assert(
      fc.property(
        fc.string({ unit: fc.constantFrom(...ALPHABET.split("")), maxLength: 12 }),
        (text) => {
          const bytes = fromBase64url(text);
          if (bytes !== undefined) {
            expect(base64url(bytes)).toBe(text);
          }
        },
      ),
      settings(),
    );
  });

  test("refuses another text for the same bytes", () => {
    expect(fromBase64url("AA")).toEqual(new Uint8Array([0]));
    expect(fromBase64url("AB")).toBeUndefined();
    expect(fromBase64url("aa")).toBeUndefined();
  });
});

describe("createSealer", () => {
  test("opens what it sealed for the same purpose, as JSON carries it", async () => {
    await fc.assert(
      fc.asyncProperty(purposes, payloads, async (purpose, payload) => {
        // JSON has no -0, so a sealed -0 opens as 0.
        const opened = await sealer.open(purpose, await sealer.seal(purpose, payload));
        expect(JSON.stringify(opened)).toBe(JSON.stringify(payload));
      }),
      settings(),
    );
  });

  test("refuses a sealed value with any byte changed", async () => {
    await fc.assert(
      fc.asyncProperty(
        purposes,
        payloads,
        fc.nat(),
        fc.integer({ min: 1, max: 255 }),
        async (purpose, payload, place, change) => {
          const bytes = fromBase64url(await sealer.seal(purpose, payload))!;
          bytes[place % bytes.length]! ^= change;
          expect(await sealer.open(purpose, base64url(bytes))).toBeUndefined();
        },
      ),
      settings(),
    );
  });

  test("refuses a sealed value with any character changed", async () => {
    await fc.assert(
      fc.asyncProperty(
        purposes,
        payloads,
        fc.nat(),
        fc.integer({ min: 1, max: ALPHABET.length - 1 }),
        async (purpose, payload, place, shift) => {
          const sealed = await sealer.seal(purpose, payload);
          const at = place % sealed.length;
          const other = ALPHABET[(ALPHABET.indexOf(sealed[at]!) + shift) % ALPHABET.length]!;
          const changed = `${sealed.slice(0, at)}${other}${sealed.slice(at + 1)}`;
          expect(await sealer.open(purpose, changed)).toBeUndefined();
        },
      ),
      settings(),
    );
  });
});
