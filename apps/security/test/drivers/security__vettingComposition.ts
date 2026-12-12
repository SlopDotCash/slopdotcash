// spec/security/vettingComposition.md, "Story: Only a qualified clean scan of the exact repository identity clears it"
import { Effect } from "effect";
import type { Driver, Options } from "../../gen/security__vettingComposition.conformance.ts";
import type { Event, Vetting } from "../../gen/security__vettingComposition.ts";
import { vettingReceive, vettingRun, vettingSend } from "../../src/admission/record.vibe";

type Run = Effect.Success<ReturnType<typeof vettingRun>>;

const runs = new Map<string, Run>();

async function runOf(key: string): Promise<Run> {
  const found = runs.get(key);
  if (found !== undefined) return found;
  const made = await Effect.runPromise(vettingRun());
  runs.set(key, made);
  return made;
}

async function outcome(sent: Effect.Effect<Vetting, unknown>): Promise<"accepted" | "refused"> {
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
  dispatch: async (key, event: Event, by) => outcome(vettingSend(await runOf(key), event, Number(by ?? 0))),
  receive: async (key, raw, by) => outcome(vettingReceive(await runOf(key), raw, Number(by ?? 0))),
  observe: async (key) => Effect.runPromise((await runOf(key)).get()),
};

export const options: Options = { keys: ["vetting"], walks: 20, steps: 20 };
