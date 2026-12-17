/** One server's entry in .redmine/env.json, which `node scripts/redmine-env.ts up` writes. */
export interface ServerEnv {
  baseUrl: string;
  adminKey: string;
  userKey: string;
  projectIdentifier: string;
  customFields: { Severity: number; Tags: number };
}

interface Shape {
  [field: string]: "string" | "number" | Shape;
}

const SERVER: Shape = {
  baseUrl: "string",
  adminKey: "string",
  userKey: "string",
  projectIdentifier: "string",
  customFields: { Severity: "number", Tags: "number" },
};

function fieldsOf(value: unknown): Map<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? new Map(Object.entries(value))
    : undefined;
}

function kindOf(value: unknown): string {
  if (value === null) {
    return "null";
  }
  if (Array.isArray(value)) {
    return "an array";
  }
  return typeof value === "object" ? "an object" : `a ${typeof value}`;
}

function faults(fields: Map<string, unknown>, shape: Shape, path = ""): Array<string> {
  return Object.entries(shape).flatMap(([key, wanted]) => {
    const name = `${path}${key}`;
    const field = fields.get(key);
    if (field === undefined) {
      return [`${name} is missing`];
    }
    if (typeof wanted === "object") {
      const nested = fieldsOf(field);
      return nested === undefined
        ? [`${name} is ${kindOf(field)}, not an object`]
        : faults(nested, wanted, `${name}.`);
    }
    return typeof field === wanted ? [] : [`${name} is ${kindOf(field)}, not a ${wanted}`];
  });
}

function faultsOf(value: unknown): Array<string> {
  const fields = fieldsOf(value);
  return fields === undefined ? [`it is ${kindOf(value)}`] : faults(fields, SERVER);
}

function isServerEnv(value: unknown): value is ServerEnv {
  return faultsOf(value).length === 0;
}

export function asServerEnv(value: unknown, name: string): ServerEnv {
  if (!isServerEnv(value)) {
    throw new Error(
      `${name} is not a server entry of .redmine/env.json: ${faultsOf(value).join(", ")}`,
    );
  }
  return value;
}

function serversIn(text: string): Map<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(".redmine/env.json is not valid JSON");
  }
  const servers = fieldsOf(parsed);
  if (servers === undefined) {
    throw new Error(`.redmine/env.json holds ${kindOf(parsed)}, not an object of servers`);
  }
  return servers;
}

/** Parses .redmine/env.json into its servers, keyed by name such as "7.0" or "6.1". */
export function parseEnvFile(text: string): Map<string, ServerEnv> {
  return new Map([...serversIn(text)].map(([name, server]) => [name, asServerEnv(server, name)]));
}
