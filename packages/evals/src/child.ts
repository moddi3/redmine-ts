import { spawn } from "node:child_process";

export interface Exit {
  stdout: string;
  stderr: string;
  code: number | null;
  timedOut: boolean;
  ms: number;
}

export interface ChildOptions {
  cwd: string;
  env: Record<string, string>;
  timeoutMs: number;
  /** Sees each complete stdout line as it arrives. A string it returns stops the child as a refusal. */
  onLine?: (line: string) => string | undefined;
}

export class Refused extends Error {
  override readonly name = "Refused";
}

/** Runs a command with stdin closed, and kills it after `timeoutMs` or when `onLine` refuses. */
export function runChild(bin: string, args: Array<string>, options: ChildOptions): Promise<Exit> {
  const started = performance.now();
  return new Promise((done, fail) => {
    const child = spawn(bin, args, {
      cwd: options.cwd,
      env: options.env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    let pending = "";
    let refusal: string | undefined;
    child.stdout.on("data", (chunk: Buffer) => {
      const text = chunk.toString();
      stdout += text;
      if (options.onLine === undefined || refusal !== undefined) {
        return;
      }
      const lines = (pending + text).split("\n");
      pending = lines.pop() ?? "";
      for (const line of lines) {
        refusal = options.onLine(line);
        if (refusal !== undefined) {
          child.kill("SIGKILL");
          return;
        }
      }
    });
    child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, options.timeoutMs);
    child.on("error", fail);
    child.on("close", (code) => {
      clearTimeout(timer);
      if (refusal !== undefined) {
        fail(new Refused(refusal));
        return;
      }
      done({ stdout, stderr, code, timedOut, ms: Math.round(performance.now() - started) });
    });
  });
}
