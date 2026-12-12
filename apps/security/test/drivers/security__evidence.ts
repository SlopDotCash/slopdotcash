// spec/security/evidence.md, "Story: Preserve every retained reference to shared evidence"
import { Effect } from "effect";
import type { Driver, Options } from "../../gen/security__evidence.conformance.ts";
import type { Event, Evidence } from "../../gen/security__evidence.ts";
import { evidenceReceive, evidenceRun, evidenceSend } from "../../src/evidence/store.vibe";

type Run = Effect.Success<ReturnType<typeof evidenceRun>>;

const runs = new Map<string, Run>();

async function runOf(key: string): Promise<Run> {
  const found = runs.get(key);
  if (found !== undefined) return found;
  const made = await Effect.runPromise(evidenceRun());
  runs.set(key, made);
  return made;
}

async function outcome(sent: Effect.Effect<Evidence, unknown>): Promise<"accepted" | "refused"> {
  return Effect.runPromise(
    sent.pipe(
      Effect.as("accepted" as const),
      Effect.catchTags({ Rejected: () => Effect.succeed("refused" as const), NotAnEvent: () => Effect.succeed("refused" as const) }),
    ),
  );
}

export const driver: Driver = {
  reset: () => {
    runs.clear();
  },
  dispatch: async (key, event: Event, by) => outcome(evidenceSend(await runOf(key), event, Number(by ?? 0))),
  receive: async (key, raw, by) => outcome(evidenceReceive(await runOf(key), raw, Number(by ?? 0))),
  observe: async (key) => Effect.runPromise((await runOf(key)).get()),
};

export const options: Options = { keys: ["evidence"], walks: 20, steps: 25 };
