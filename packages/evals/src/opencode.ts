import { execFileSync, spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

export const MODEL = "opencode/muse-ember-1.1-free";

const proxy = resolve(import.meta.dirname, "mcp-proxy.ts");

export interface Sandbox {
  project: string;
  home: string;
  callLog: string;
  remove(): Promise<void>;
}

export interface ServerSpec {
  command: Array<string>;
  url: string;
  apiKey: string;
  codemode: boolean;
}

export function openCodeConfig(server: ServerSpec, callLog: string) {
  return {
    $schema: "https://opencode.ai/config.json",
    autoupdate: false,
    share: "disabled",
    permissions: [
      { action: "*", resource: "*", effect: "deny" },
      { action: "redmine_*", resource: "*", effect: "allow" },
      ...(server.codemode ? [{ action: "execute", resource: "*", effect: "allow" }] : []),
    ],
    mcp: {
      redmine: {
        type: "local",
        codemode: server.codemode,
        command: [process.execPath, proxy, callLog, "--", ...server.command],
        environment: { REDMINE_URL: server.url, REDMINE_API_KEY: server.apiKey },
      },
    },
  };
}

export function openCodeEnv(home: string) {
  return {
    PATH: "/usr/bin:/bin",
    HOME: home,
    XDG_CONFIG_HOME: join(home, ".config"),
    XDG_DATA_HOME: join(home, ".local/share"),
    XDG_CACHE_HOME: join(home, ".cache"),
    XDG_STATE_HOME: join(home, ".local/state"),
    OPENCODE_DISABLE_AUTOUPDATE: "1",
    OPENCODE_DISABLE_CLAUDE_CODE: "1",
    TERM: "dumb",
  };
}

export async function sandbox(server: ServerSpec): Promise<Sandbox> {
  const dir = await realpath(await mkdtemp(join(tmpdir(), "redmine-eval-")));
  const project = join(dir, "project");
  const home = join(dir, "home");
  const callLog = join(dir, "mcp-calls.jsonl");
  await mkdir(project);
  await mkdir(home);
  await writeFile(callLog, "");
  await writeFile(
    join(project, "opencode.json"),
    JSON.stringify(openCodeConfig(server, callLog), null, 2),
  );
  return { project, home, callLog, remove: () => rm(dir, { recursive: true, force: true }) };
}

interface Exit {
  stdout: string;
  stderr: string;
  code: number | null;
  timedOut: boolean;
  ms: number;
}

function exec(bin: string, args: Array<string>, box: Sandbox, timeoutMs: number): Promise<Exit> {
  const started = performance.now();
  return new Promise((done, fail) => {
    const child = spawn(bin, args, {
      cwd: box.project,
      env: openCodeEnv(box.home),
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);
    child.on("error", fail);
    child.on("close", (code) => {
      clearTimeout(timer);
      done({ stdout, stderr, code, timedOut, ms: Math.round(performance.now() - started) });
    });
  });
}

export async function assertHermetic(bin: string, box: Sandbox): Promise<void> {
  const { stdout, stderr, code } = await exec(
    bin,
    ["debug", "config", "--standalone"],
    box,
    60_000,
  );
  if (code !== 0) {
    throw new Error(`opencode debug config failed with ${code}: ${stderr}`);
  }
  const sources: unknown = JSON.parse(stdout);
  const paths = Array.isArray(sources)
    ? sources.map((s: { path?: unknown }) => String(s.path))
    : [];
  const outside = paths.filter(
    (path) => !path.startsWith(box.home) && !path.startsWith(box.project),
  );
  if (paths.length === 0 || outside.length > 0) {
    throw new Error(`OpenCode reads config outside the sandbox: ${JSON.stringify(paths)}`);
  }
}

export async function runAgent(
  bin: string,
  box: Sandbox,
  prompt: string,
  timeoutMs: number,
): Promise<Exit & { callLog: string }> {
  const exit = await exec(
    bin,
    ["run", "--standalone", "--model", MODEL, "--format", "json", prompt],
    box,
    timeoutMs,
  );
  return { ...exit, callLog: await readFile(box.callLog, "utf8") };
}

export function openCodeVersion(bin: string): string {
  const printed = execFileSync(bin, ["--version"], {
    encoding: "utf8",
    env: { PATH: "/usr/bin:/bin" },
  });
  return printed.trim().replace(/^opencode\s+v?/i, "");
}
