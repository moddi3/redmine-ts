import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, it } from "vite-plus/test";

/** One server of `node scripts/redmine-plugins.ts up`, which writes .redmine/plugins.json. */
export interface PluginServer {
  name: string;
  baseUrl: string;
  adminKey: string;
  memberKey: string;
  doerKey: string;
  viewerKey: string;
  outsiderKey: string;
  projectIdentifier: string;
}

const envFile = fileURLToPath(new URL("../../../../.redmine/plugins.json", import.meta.url));

const KEYS = [
  "baseUrl",
  "adminKey",
  "memberKey",
  "doerKey",
  "viewerKey",
  "outsiderKey",
  "projectIdentifier",
] as const;

function pluginServers(): Array<PluginServer> {
  if (!existsSync(envFile)) {
    if (process.env.REDMINE_PLUGINS === "1") {
      throw new Error(`${envFile} is missing: run \`node scripts/redmine-plugins.ts up\` first`);
    }
    return [];
  }
  const parsed: unknown = JSON.parse(readFileSync(envFile, "utf8"));
  const entries = typeof parsed === "object" && parsed !== null ? Object.entries(parsed) : [];
  return entries.map(([name, value]: [string, unknown]) => {
    const fields = new Map<string, unknown>(
      typeof value === "object" && value !== null ? Object.entries(value) : [],
    );
    const field = (key: (typeof KEYS)[number]): string => {
      const text = fields.get(key);
      if (typeof text !== "string") {
        throw new Error(`${name} in ${envFile} has no ${key}: run \`up\` again`);
      }
      return text;
    };
    return {
      name,
      baseUrl: field("baseUrl"),
      adminKey: field("adminKey"),
      memberKey: field("memberKey"),
      doerKey: field("doerKey"),
      viewerKey: field("viewerKey"),
      outsiderKey: field("outsiderKey"),
      projectIdentifier: field("projectIdentifier"),
    };
  });
}

export function describePluginServers(title: string, body: (server: PluginServer) => void): void {
  const servers = pluginServers();
  if (servers.length === 0) {
    describe.skip(title, () =>
      it("needs .redmine/plugins.json: run `node scripts/redmine-plugins.ts up`", () => {}),
    );
    return;
  }
  describe.each(servers)(`[$name] ${title}`, body);
}
