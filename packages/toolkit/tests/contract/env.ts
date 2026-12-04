import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnvFile } from "../../../../scripts/env-file.ts";
import { describe, it } from "vite-plus/test";

export interface ContractServer {
  name: string;
  version: "6.1" | "7.0";
  baseUrl: string;
  adminKey: string;
  jsmithKey: string;
  projectIdentifier: string;
  customFields: Record<string, number>;
}

const envFile = fileURLToPath(new URL("../../../../.redmine/env.json", import.meta.url));

function contractServers(): Array<ContractServer> {
  if (!existsSync(envFile)) {
    if (process.env.REDMINE_CONTRACT === "1") {
      throw new Error(`${envFile} is missing: run \`node scripts/redmine-env.ts up\` first`);
    }
    return [];
  }
  const env = parseEnvFile(readFileSync(envFile, "utf8"));
  return [...env].map(([name, { userKey, ...server }]) => ({
    ...server,
    jsmithKey: userKey,
    name,
    version: name.startsWith("6.1") ? "6.1" : "7.0",
  }));
}

export function describeServers(title: string, body: (server: ContractServer) => void): void {
  const servers = contractServers();
  if (servers.length === 0) {
    describe.skip(title, () =>
      it("needs .redmine/env.json: run `node scripts/redmine-env.ts up`", () => {}),
    );
    return;
  }
  describe.each(servers)(`[$name] ${title}`, body);
}
