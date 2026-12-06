// spec/contributor/commandCompletion.md, "The helper retains a nonzero exit and its bounded diagnostic output"; spec/contributor/commandCompletion.md, "Outer release can fail after publication without erasing earlier evidence"
import type { Driver, Options } from "../../gen/contributor__commandCompletion.conformance.ts";
import type { Completion, Event } from "../../gen/contributor__commandCompletion.ts";
import { removeRoot, scriptRoot } from "../support/scripts/fixture.ts";

interface Spawned {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
}

interface LiveReport {
  createGhCommandBudget(spawn: (command: string, args: ReadonlyArray<string>) => Spawned): {
    readonly count: number;
    run(command: string, args: ReadonlyArray<string>): Spawned;
  };
}

const sandbox = scriptRoot("command-completion-driver");
const live = (await import(sandbox.url)) as LiveReport;

const initialCompletion = (): Completion => ({
  phase: "Running",
  command: "PendingCommand",
  primary: "NoFailure",
  outputRetained: false,
  requestCleanupFailed: false,
  releaseFailed: false,
  reportPublished: false,
  result: "PendingExit",
});

const states = new Map<string, Completion>();
const stateOf = (key: string): Completion => {
  const found = states.get(key);
  if (found !== undefined) return found;
  const made = initialCompletion();
  states.set(key, made);
  return made;
};

export const driver: Driver & AsyncDisposable = {
  reset: () => states.clear(),
  dispatch: (key, event: Event) => {
    const s = stateOf(key);
    switch (event.type) {
      case "finishCommand": {
        if (s.phase !== "Running" || event.commandResult === "PendingCommand") return "refused";
        let outputRetained = false;
        let failed = false;
        const budget = live.createGhCommandBudget(() => {
          if (event.commandResult === "SuccessfulCommand") return { status: 0, stdout: '{"ok":true}', stderr: "" };
          if (event.commandResult === "NonzeroCommand") return { status: 1, stdout: "partial", stderr: "gh failed" };
          throw new Error("spawn ENOENT");
        });
        try {
          const ran = budget.run("gh", ["api", "user"]);
          if (ran.status !== 0) {
            failed = true;
            outputRetained = ran.stderr.includes("gh failed") && ran.stdout === "partial";
          }
        } catch {
          failed = true;
          outputRetained = false;
        }
        if ((event.commandResult === "SuccessfulCommand") === failed) {
          throw new Error(`createGhCommandBudget disagreed on ${event.commandResult}`);
        }
        states.set(key, {
          ...s,
          phase: "CleaningRequest",
          command: event.commandResult,
          primary: failed ? "CommandFailure" : "NoFailure",
          outputRetained,
        });
        return "accepted";
      }
      case "cleanupRequest": {
        if (s.phase !== "CleaningRequest") return "refused";
        states.set(key, {
          ...s,
          phase: "Classifying",
          requestCleanupFailed: event.failed,
          primary: event.failed && s.primary === "NoFailure" ? "RequestCleanupFailure" : s.primary,
        });
        return "accepted";
      }
      case "classify": {
        if (s.phase !== "Classifying") return "refused";
        states.set(key, {
          ...s,
          phase: "Releasing",
          reportPublished: s.primary === "NoFailure",
        });
        return "accepted";
      }
      case "release": {
        if (s.phase !== "Releasing") return "refused";
        states.set(key, {
          ...s,
          phase: "Done",
          releaseFailed: event.failed,
          primary: event.failed && s.primary === "NoFailure" ? "ReleaseFailure" : s.primary,
          result: event.failed || s.primary !== "NoFailure" ? "FailedExit" : "SuccessfulExit",
        });
        return "accepted";
      }
    }
  },
  observe: (key) => stateOf(key),
  [Symbol.asyncDispose]: () => {
    removeRoot(sandbox.root);
    return Promise.resolve();
  },
};

export const options: Options = { keys: ["completion"] };
