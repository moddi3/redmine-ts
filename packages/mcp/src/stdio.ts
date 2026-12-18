import type { Server } from "@modelcontextprotocol/server";
import { localFiles } from "@redmine-ts/toolkit/node";
import type { CliCommand } from "./config.ts";
import { checkCredential } from "./redmine-key.ts";
import { clientRoots } from "./roots.ts";
import { redmineMcpServer } from "./server.ts";

export function stdioServer(
  command: Extract<CliCommand, { kind: "serve" }>,
  onError: (error: Error) => void,
): () => Promise<Server> {
  const {
    config,
    filesDir,
    readDirs = [],
    readRoots,
    dangerouslyRevealApiKeys,
    maxResultBytes,
    tools,
    textFormatting,
    plugins,
  } = command;
  const admin = checkCredential(config, { onError }).then((verdict) =>
    verdict.kind === "ok" ? verdict.admin : undefined,
  );
  return async () => {
    const fixed = filesDir === undefined ? undefined : localFiles(filesDir, { readDirs });
    const roots = readRoots && fixed !== undefined ? clientRoots(onError, fixed) : undefined;
    const files =
      fixed === undefined || roots === undefined
        ? fixed
        : localFiles(fixed.dir, { readDirs, moreReadDirs: roots.dirs });
    return redmineMcpServer(
      config,
      {
        files,
        dangerouslyRevealApiKeys,
        maxResultBytes,
        admin: await admin,
        tools,
        textFormatting,
        plugins,
      },
      roots,
    );
  };
}
