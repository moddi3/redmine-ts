import { isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import {
  CLIENT_CAPABILITIES_META_KEY,
  inputRequired,
  inputResponse,
} from "@modelcontextprotocol/server";
import type { CallToolRequestParams, Root } from "@modelcontextprotocol/server";
import type { ClientRoots } from "./server.ts";

const OffersRoots = z.object({
  [CLIENT_CAPABILITIES_META_KEY]: z.object({ roots: z.looseObject({}) }),
});

export function clientRoots(onError: (error: Error) => void): ClientRoots {
  let listed: Promise<ReadonlyArray<string>> = Promise.resolve([]);
  return {
    dirs: () => listed,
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
    ask({ name, arguments: args }, { mcpReq: { envelope, inputResponses } }) {
      if (inputResponses !== undefined) {
        const answer = inputResponse(inputResponses, "roots");
        if (answer.kind === "roots") {
          listed = Promise.resolve(directories(answer.roots));
        }
        return undefined;
      }
      return OffersRoots.safeParse(envelope).success &&
        name === "attachments_upload" &&
        readsAbsolutePath(args)
        ? inputRequired({ inputRequests: { roots: inputRequired.listRoots() } })
        : undefined;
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

function readsAbsolutePath(args: CallToolRequestParams["arguments"]): boolean {
  const files = args?.files;
  return (
    Array.isArray(files) &&
    files.some(
      (file: unknown) =>
        typeof file === "object" &&
        file !== null &&
        "path" in file &&
        typeof file.path === "string" &&
        isAbsolute(file.path),
    )
  );
}
