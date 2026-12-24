// spec/points/localGitObjects.md, "A line proof or an implementation digest takes its objects from the local clone first, checked like a GitHub fetch, and asks GitHub only for what the clone cannot give"
import { fork } from "node:child_process";
import type { Command, Output } from "./process.vibe";

export type HelperRequest = { readonly kind: "run"; readonly id: number; readonly command: Command } | { readonly kind: "stop"; readonly id: number };

export type HelperReply =
  | { readonly kind: "started"; readonly id: number; readonly pid: number }
  | { readonly kind: "answered"; readonly id: number; readonly output: Output }
  | { readonly kind: "refused"; readonly id: number };

export interface HelperProcess {
  /** @throws {never} */
  send(request: HelperRequest): void;
  /** @throws {never} */
  close(): void;
  /** @throws {never} */
  abandon(reason: string): void;
}

function unsent(): void {
  return undefined;
}

/** @throws {never} */
export function startHelper(program: URL, execArgv: ReadonlyArray<string>, onReply: (reply: HelperReply) => void, onGone: (reason: string) => void): HelperProcess {
  const child = fork(program, [], { execArgv: [...execArgv], env: {}, serialization: "advanced", stdio: ["ignore", "ignore", "ignore", "ipc"] });
  let ended = false;
  let closing = false;
  const end = (reason: string) => {
    if (ended) return;
    ended = true;
    child.kill("SIGKILL");
    onGone(reason);
  };
  child.on("message", (reply) => {
    if (!ended) onReply(reply as HelperReply);
  });
  child.on("error", (error) => end("code" in error && typeof error.code === "string" ? error.code : "could not start"));
  child.on("exit", (code, signal) => end(signal === null ? `exit code ${code}` : `signal ${signal}`));
  child.on("disconnect", () => {
    if (!closing) child.kill("SIGKILL");
  });
  return {
    send: (request) => {
      try {
        child.send(request, unsent);
      } catch {
        end("could not be asked");
      }
    },
    close: () => {
      closing = true;
      if (child.connected) child.disconnect();
    },
    abandon: end,
  };
}

/** @throws {never} */
export function attachHelper(onRequest: (request: HelperRequest) => void, onClosed: () => void): (reply: HelperReply) => void {
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(signal, unsent);
  process.on("message", (request) => onRequest(request as HelperRequest));
  process.on("disconnect", onClosed);
  return (reply) => {
    process.send?.(reply, undefined, undefined, unsent);
  };
}

/** @throws {never} */
export function leaveHelper(): void {
  process.exit(0);
}

/** @throws {never} */
function groupLeader(pid: number): boolean {
  return Number.isSafeInteger(pid) && pid > 1;
}

/** @throws {never} */
export function killGroup(pid: number): void {
  if (!groupLeader(pid)) return;
  try {
    process.kill(-pid, "SIGKILL");
  } catch {
    return;
  }
}

/** @throws {never} */
export function groupAlive(pid: number): boolean {
  if (!groupLeader(pid)) return false;
  try {
    process.kill(-pid, 0);
    return true;
  } catch {
    return false;
  }
}
