// spec/security/journey.md, "Story: Carry one report from durable receipt to a decision and optional forwarding"
import { Effect } from "effect";
import type { Driver, Options } from "../../gen/security__journey.conformance.ts";
import type { Event, Journey } from "../../gen/security__journey.ts";
import { journeyReceive, journeyRun, journeySend } from "../../src/intake/journey.vibe";

type Run = Effect.Success<ReturnType<typeof journeyRun>>;

const runs = new Map<string, Run>();

async function runOf(key: string): Promise<Run> {
  const found = runs.get(key);
  if (found !== undefined) return found;
  const made = await Effect.runPromise(journeyRun());
  runs.set(key, made);
  return made;
}

async function outcome(sent: Effect.Effect<Journey, unknown>): Promise<"accepted" | "refused"> {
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
  dispatch: async (key, event: Event, by) => outcome(journeySend(await runOf(key), event, Number(by ?? 0))),
  receive: async (key, raw, by) => outcome(journeyReceive(await runOf(key), raw, Number(by ?? 0))),
  observe: async (key) => Effect.runPromise((await runOf(key)).get()),
};

export const options: Options = { keys: ["journey"], walks: 20, steps: 20 };
