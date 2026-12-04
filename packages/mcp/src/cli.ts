#!/usr/bin/env node
import { createServer } from "node:http";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { parseCli, USAGE } from "./config.ts";
import { createRedmineMcpHandler } from "./http.ts";
import { toNodeListener } from "./node-http.ts";
import { publicPaths } from "./oauth/web.ts";
import { stdioServer } from "./stdio.ts";

function report(error: Error) {
  return console.error(`redmine-mcp: ${error.message}`);
}

const command = parseCli(process.argv.slice(2), process.env);
switch (command.kind) {
  case "help":
    console.log(USAGE);
    break;
  case "error":
    console.error(`redmine-mcp: ${command.message}\n\nRun redmine-mcp --help for the settings.`);
    process.exitCode = 2;
    break;
  case "http": {
    for (const warning of command.warnings) {
      console.error(`redmine-mcp: ${warning}`);
    }
    const { publicUrl, oauth } = command.options;
    const paths = publicUrl === undefined ? undefined : publicPaths(new URL(publicUrl));
    const mcp = createRedmineMcpHandler({ ...command.options, onError: report });
    const server = createServer(
      toNodeListener(
        async (request) =>
          paths !== undefined || new URL(request.url).pathname === "/mcp"
            ? mcp(request)
            : new Response("Not Found: the MCP endpoint is /mcp", { status: 404 }),
        report,
      ),
    );
    server.on("error", (error) => {
      report(error);
      process.exitCode = 1;
    });
    server.listen(command.port, command.host, () => {
      const bound = server.address();
      if (bound === null || typeof bound === "string") {
        throw new TypeError("The server is not listening on a TCP port");
      }
      const { address, family, port } = bound;
      const host = family === "IPv6" ? `[${address}]` : address;
      console.error(
        `redmine-mcp: serving MCP at http://${host}:${port}${paths?.endpoint ?? "/mcp"}`,
      );
      if (paths !== undefined && oauth?.redmineApp !== undefined) {
        console.error(
          `redmine-mcp: OAuth for ${paths.resource}; the Redmine application's redirect URI is ${paths.origin}${paths.callback}`,
        );
      }
    });
    const signals = ["SIGINT", "SIGTERM"] as const;
    const closeAndRestoreDefaultSignals = () => {
      for (const signal of signals) {
        process.off(signal, closeAndRestoreDefaultSignals);
      }
      server.close();
    };
    for (const signal of signals) {
      process.on(signal, closeAndRestoreDefaultSignals);
    }
    break;
  }
  case "serve": {
    serveStdio(stdioServer(command, report), { onerror: report });
  }
}
