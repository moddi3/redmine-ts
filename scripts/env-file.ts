/** One server's entry in .redmine/env.json, which `node scripts/redmine-env.ts up` writes. */
export interface ServerEnv {
  baseUrl: string;
  adminKey: string;
  userKey: string;
  projectIdentifier: string;
  customFields: { Severity: number; Tags: number };
}

function fieldsOf(value: unknown): Map<string, unknown> | undefined {
  return typeof value === "object" && value !== null ? new Map(Object.entries(value)) : undefined;
}

function isServerEnv(value: unknown): value is ServerEnv {
  const fields = fieldsOf(value);
  const customFields = fieldsOf(fields?.get("customFields"));
  return (
    ["baseUrl", "adminKey", "userKey", "projectIdentifier"].every(
      (key) => typeof fields?.get(key) === "string",
    ) && ["Severity", "Tags"].every((key) => typeof customFields?.get(key) === "number")
  );
}

export function asServerEnv(value: unknown, name: string): ServerEnv {
  if (!isServerEnv(value)) {
    throw new Error(`${name} is not a server entry of .redmine/env.json: ${JSON.stringify(value)}`);
  }
  return value;
}

/** Parses .redmine/env.json into its servers, keyed by name such as "7.0" or "6.1". */
export function parseEnvFile(text: string): Map<string, ServerEnv> {
  const parsed: unknown = JSON.parse(text);
  const servers = fieldsOf(parsed);
  if (servers === undefined) {
    throw new Error(`.redmine/env.json holds ${JSON.stringify(parsed)}, not an object of servers`);
  }
  return new Map([...servers].map(([name, server]) => [name, asServerEnv(server, name)]));
}
