import { ACCESS_MODES, isAtLeastAsStrict } from "@redmine-ts/sdk";
import type { Access } from "@redmine-ts/sdk";
import { allows } from "@redmine-ts/toolkit";
import type { Tier } from "@redmine-ts/toolkit";
import * as fc from "fast-check";
import { describe, expect, test } from "vite-plus/test";
import { accessFor, grantedScopes, scopesFor, scopesNeeded } from "../../src/oauth/scopes.ts";
import type { Scope } from "../../src/oauth/scopes.ts";
import { settings } from "../../../sdk/tests/properties.ts";

const SCOPES_LEAST_TO_MOST: ReadonlyArray<Scope> = [
  "redmine:read",
  "redmine:write",
  "redmine:delete",
];

const modes = fc.constantFrom(...ACCESS_MODES);
const tiers = fc.constantFrom<Tier>("read", "write", "delete");

const everyModeAllowingHigherAllowsLower = (lower: Tier, higher: Tier) =>
  ACCESS_MODES.every((mode) => !allows(mode, higher) || allows(mode, lower));

const stricter = (a: Access, b: Access): Access => (isAtLeastAsStrict(a, b) ? a : b);

describe("scopes and access modes", () => {
  test("give back the access mode whose scopes they are", async () => {
    await fc.assert(
      fc.property(modes, (mode) => {
        expect(accessFor(scopesFor(mode))).toBe(mode);
      }),
      settings(),
    );
  });

  test("need the scopes of the strictest mode that allows a tier, and more for a higher tier", async () => {
    await fc.assert(
      fc.property(tiers, tiers, (lower, higher) => {
        const needed = scopesNeeded(higher);
        const mode = accessFor(needed)!;
        expect(allows(mode, higher)).toBe(true);
        expect(
          ACCESS_MODES.filter((one) => allows(one, higher)).every((one) =>
            isAtLeastAsStrict(mode, one),
          ),
        ).toBe(true);
        fc.pre(everyModeAllowingHigherAllowsLower(lower, higher));
        expect(needed.slice(0, scopesNeeded(lower).length)).toEqual(scopesNeeded(lower));
      }),
      settings(),
    );
  });

  test("grant the scopes from the least up to the lower of the top one asked and the top one the mode offers", async () => {
    const names = fc.array(
      fc.constantFrom(...SCOPES_LEAST_TO_MOST, "openid", "", "redmine:admin"),
      {
        maxLength: 4,
      },
    );
    await fc.assert(
      fc.property(fc.option(names), modes, (asked, mode) => {
        const requested = asked === null ? null : asked.join(" ");
        const granted = grantedScopes(requested, mode);
        const known = SCOPES_LEAST_TO_MOST.filter((scope) => asked?.includes(scope));
        if (asked !== null && asked.some((name) => name !== "") && known.length === 0) {
          expect(granted).toBeUndefined();
          return;
        }
        expect(granted).toEqual(SCOPES_LEAST_TO_MOST.slice(0, granted?.length));
        const top = known.at(-1);
        expect(accessFor(granted!)).toBe(
          top === undefined ? mode : stricter(mode, accessFor([top])!),
        );
      }),
      settings(),
    );
  });
});
