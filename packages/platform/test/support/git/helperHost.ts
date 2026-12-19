// spec/points/localGitObjects.md, "A line proof or an implementation digest takes its objects from the local clone first, checked like a GitHub fetch, and asks GitHub only for what the clone cannot give"
import { spawn } from "node:child_process";

export const ownPid = process.pid;
export const ownExecArgv: ReadonlyArray<string> = process.execArgv;
export const ownArguments: ReadonlyArray<string> = process.argv.slice(2);

/** @throws {never} */
export function recordingConsole(lines: string[]): typeof globalThis.console {
  return { ...globalThis.console, error: (...parts: ReadonlyArray<unknown>) => void lines.push(parts.join(" ")) };
}

export interface Started {
  readonly pid: number | undefined;
  /** @throws {never} */
  kill(): void;
}

/** @throws {never} */
export function startNode(args: ReadonlyArray<string>): Started {
  const child = spawn(process.execPath, [...args], { stdio: "ignore" });
  return { pid: child.pid, kill: () => void child.kill("SIGKILL") };
}

/** @throws {never} */
export function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
