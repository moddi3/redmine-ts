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
  } = command;
  const admin = checkCredential(config, { onError }).then((verdict) =>
    verdict.kind === "ok" ? verdict.admin : undefined,
  );
  return async () => {
    const roots = readRoots ? clientRoots(onError) : undefined;
    const reads =
      roots === undefined && readDirs.length === 0
        ? undefined
        : async () => [...readDirs, ...((await roots?.dirs()) ?? [])];
    const files =
      filesDir === undefined
        ? undefined
        : localFiles(filesDir, reads === undefined ? {} : { readDirs: reads });
    return redmineMcpServer(
      config,
      {
        files,
        dangerouslyRevealApiKeys,
        maxResultBytes,
        admin: await admin,
        tools,
        textFormatting,
      },
      roots,
    );
  };
}
