import { createRedmine } from "@redmine-ts/sdk";
import { catalog } from "@redmine-ts/sdk/catalog";
import { describe, expect, test } from "vite-plus/test";

const rm = createRedmine({ baseUrl: "https://redmine.test" });

describe("every catalog entry names a method of the client", () => {
  test.each(catalog.map((entry) => [`${entry.namespace}.${entry.verb}`, entry] as const))(
    "%s",
    (_, { namespace, verb }) => {
      const verbs: unknown = Object.getOwnPropertyDescriptor(rm, namespace)?.value;
      expect(verbs).toBeTypeOf("object");
      expect(Object.getOwnPropertyDescriptor(verbs, verb)?.value).toBeTypeOf("function");
    },
  );
});
