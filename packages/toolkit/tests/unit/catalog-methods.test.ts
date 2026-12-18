import { createRedmine } from "@redmine-ts/sdk";
import { catalog } from "@redmine-ts/sdk/catalog";
import { describe, expect, test } from "vite-plus/test";

const rm = createRedmine({ baseUrl: "https://redmine.test" });

const hasMethod = (namespace: string, verb: string): boolean => {
  const verbs: unknown = Object.getOwnPropertyDescriptor(rm, namespace)?.value;
  return (
    typeof verbs === "object" &&
    verbs !== null &&
    typeof Object.getOwnPropertyDescriptor(verbs, verb)?.value === "function"
  );
};

describe("every catalog entry names a method of the client", () => {
  test.each(catalog.map((entry) => [`${entry.namespace}.${entry.verb}`, entry] as const))(
    "%s",
    (_, entry) => {
      expect(hasMethod(entry.namespace, entry.verb)).toBe(true);
    },
  );

  test("including the hand-written methods", () => {
    const names = new Set(catalog.map((entry) => `${entry.namespace}.${entry.verb}`));
    for (const name of [
      "issues.transition",
      "attachments.upload",
      "attachments.download",
      "attachments.thumbnail",
    ]) {
      expect(names, name).toContain(name);
    }
  });
});
