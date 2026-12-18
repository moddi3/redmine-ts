import { AsyncLocalStorage } from "node:async_hooks";
import { isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import {
  CLIENT_CAPABILITIES_META_KEY,
  inputRequired,
  inputResponse,
} from "@modelcontextprotocol/server";
import type { CallToolRequestParams, Root } from "@modelcontextprotocol/server";
import type { LocalFiles } from "@redmine-ts/toolkit";
import type { ClientRoots } from "./server.ts";

const OffersRoots = z.object({
  [CLIENT_CAPABILITIES_META_KEY]: z.object({ roots: z.looseObject({}) }),
});

/** `fixed` reads the files directory and the read directories, without the roots. */
export function clientRoots(onError: (error: Error) => void, fixed: LocalFiles): ClientRoots {
  let listed: Promise<ReadonlyArray<string>> = Promise.resolve([]);
  // Roots that a 2026-07-28 client answers apply only to the call that carries them.
  const answered = new AsyncLocalStorage<ReadonlyArray<string>>();
  return {
    dirs: async () => answered.getStore() ?? listed,
    watch(server) {
      const list = () => {
        if (server.getClientCapabilities()?.roots === undefined) {
          return;
        }
        listed = server.listRoots().then(
          ({ roots }) => directories(roots),
          (error: unknown) => {
            onError(error instanceof Error ? error : new Error(String(error)));
            return [];
          },
        );
      };
      server.oninitialized = list;
      server.setNotificationHandler("notifications/roots/list_changed", list);
    },
    async call({ name, arguments: args }, { mcpReq: { envelope, inputResponses } }, run) {
      if (inputResponses !== undefined) {
        const answer = inputResponse(inputResponses, "roots");
        return answer.kind === "roots" ? answered.run(directories(answer.roots), run) : run();
      }
      return OffersRoots.safeParse(envelope).success &&
        name === "attachments_upload" &&
        (await readsElsewhere(args, fixed))
        ? inputRequired({ inputRequests: { roots: inputRequired.listRoots() } })
        : run();
    },
  };
}

/** fileURLToPath throws for a scheme other than file:, and outside Windows for a host such as file://host/share. */
function directories(roots: ReadonlyArray<Root>): ReadonlyArray<string> {
  return roots.flatMap(({ uri }) => {
    try {
      return [fileURLToPath(uri)];
    } catch {
      return [];
    }
  });
}

async function readsElsewhere(
  args: CallToolRequestParams["arguments"],
  fixed: LocalFiles,
): Promise<boolean> {
  const files: unknown = args?.files;
  const paths = Array.isArray(files)
    ? files.flatMap((file: unknown) =>
        typeof file === "object" &&
        file !== null &&
        "path" in file &&
        typeof file.path === "string" &&
        isAbsolute(file.path)
          ? [file.path]
          : [],
      )
    : [];
  const found = await Promise.all(
    paths.map((path) =>
      fixed.open(path).then(
        () => true,
        () => false,
      ),
    ),
  );
  return found.includes(false);
}
