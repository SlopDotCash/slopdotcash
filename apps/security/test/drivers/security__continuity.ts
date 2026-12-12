// spec/security/continuity.md, "Story: Keep every private case and obligation through account and role changes"
import { Effect } from "effect";
import type { Driver, Options } from "../../gen/security__continuity.conformance.ts";
import type { Continuity, Event } from "../../gen/security__continuity.ts";
import { continuityReceive, continuityRun, continuitySend } from "../../src/cases/continuity.vibe";

type Run = Effect.Success<ReturnType<typeof continuityRun>>;

const runs = new Map<string, Run>();

async function runOf(key: string): Promise<Run> {
  const found = runs.get(key);
  if (found !== undefined) return found;
  const made = await Effect.runPromise(continuityRun());
  runs.set(key, made);
  return made;
}

async function outcome(sent: Effect.Effect<Continuity, unknown>): Promise<"accepted" | "refused"> {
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
  dispatch: async (key, event: Event, by) => outcome(continuitySend(await runOf(key), event, Number(by ?? 0))),
  receive: async (key, raw, by) => outcome(continuityReceive(await runOf(key), raw, Number(by ?? 0))),
  observe: async (key) => Effect.runPromise((await runOf(key)).get()),
};

export const options: Options = { keys: ["continuity"], walks: 20, steps: 20 };
