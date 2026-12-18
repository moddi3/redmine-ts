import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

const bootTimeoutMs = 10 * 60_000;

export type Compose = (...args: Array<string>) => Promise<{ stdout: string }>;

/** Runs `docker compose` against one compose file. */
export function composeWith(file: string): Compose {
  return async (...args) =>
    run("docker", ["compose", "-f", file, ...args], { maxBuffer: 64 * 1024 * 1024 });
}

/** Resolves once `url` answers 2xx, which on a fresh container means Rails has booted and migrated. */
export async function waitForHttp(name: string, url: string) {
  const deadline = Date.now() + bootTimeoutMs;
  for (;;) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (response.ok) {
        return;
      }
    } catch {}
    if (Date.now() > deadline) {
      throw new Error(`${name}: no HTTP answer from ${url} within boot timeout`);
    }
    await new Promise((done) => {
      setTimeout(done, 2000);
    });
  }
}

/** Runs `ruby` in `service` through `rails runner` and hands `parse` the JSON it prints after `marker`. */
export async function runSeed<T>(
  compose: Compose,
  service: string,
  ruby: string,
  marker: string,
  parse: (seeded: unknown) => T,
): Promise<T> {
  const { stdout } = await compose(
    "exec",
    "-T",
    "-u",
    "redmine",
    service,
    "bin/rails",
    "runner",
    "-e",
    "production",
    ruby,
  );
  const line = stdout.split("\n").find((l) => l.startsWith(marker));
  if (!line) {
    throw new Error(`${service}: seed printed no result:\n${stdout}`);
  }
  return parse(JSON.parse(line.slice(marker.length)));
}

export type Json = null | boolean | number | string | Array<Json> | JsonObject;

interface JsonObject {
  [key: string]: Json;
}

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isJson(value: unknown): value is Json {
  if (Array.isArray(value)) {
    return value.every(isJson);
  }
  if (isJsonObject(value)) {
    return Object.values(value).every(isJson);
  }
  return value === null || ["boolean", "number", "string"].includes(typeof value);
}

function parseJson(text: string): Json {
  const parsed: unknown = JSON.parse(text);
  if (!isJson(parsed)) {
    throw new Error(`not JSON: ${text}`);
  }
  return parsed;
}

/** The value at `path` inside a JSON response, or undefined where the path leaves it. */
export function at(value: Json | undefined, ...path: Array<string | number>): Json | undefined {
  let here = value;
  for (const key of path) {
    if (typeof key === "number" && Array.isArray(here)) {
      here = here[key];
    } else if (typeof key === "string" && isJsonObject(here)) {
      here = here[key];
    } else {
      return undefined;
    }
  }
  return here;
}

export function expect(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

/** Sends one REST request with `apiKey` and reads the JSON answer, if any. */
export async function requestJson(
  baseUrl: string,
  apiKey: string,
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; json: Json | undefined }> {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      "X-Redmine-API-Key": apiKey,
      Accept: "application/json",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, json: text ? parseJson(text) : undefined };
}

/**
 * Prints PASS or FAIL for each named step of a smoke run and keeps going after a failure.
 * Sets a non-zero exit code once any step fails.
 */
export function smokeStep(server: string) {
  return async (name: string, fn: () => Promise<string>) => {
    try {
      console.log(`PASS ${server} ${name}: ${await fn()}`);
    } catch (error) {
      process.exitCode = 1;
      console.log(
        `FAIL ${server} ${name}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  };
}
