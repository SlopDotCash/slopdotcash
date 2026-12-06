// spec/security/enforcement.md, "Story: Clear each repository by its own admission before work"; spec/security/enforcement.md, "Story: Exempt only by the frozen set or an audited owner-approved grant"; spec/security/enforcement.md, "Story: Two eligible contributors pause a project and a fresh clean scan resumes it"
import { Effect } from "effect";
import type { Driver, Options } from "../../gen/security__enforcement.conformance.ts";
import type { Enforcement, Event } from "../../gen/security__enforcement.ts";
import { enforcementReceive, enforcementRun, enforcementSend } from "../../src/enforcement/replay.vibe";

type Run = Effect.Success<ReturnType<typeof enforcementRun>>;

const runs = new Map<string, Run>();

async function runOf(key: string): Promise<Run> {
  const found = runs.get(key);
  if (found !== undefined) return found;
  const made = await Effect.runPromise(enforcementRun());
  runs.set(key, made);
  return made;
}

async function outcome(sent: Effect.Effect<Enforcement, unknown>): Promise<"accepted" | "refused"> {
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
  dispatch: async (key, event: Event, by) => outcome(enforcementSend(await runOf(key), event, Number(by ?? 0))),
  receive: async (key, raw, by) => outcome(enforcementReceive(await runOf(key), raw, Number(by ?? 0))),
  observe: async (key) => Effect.runPromise((await runOf(key)).get()),
};

export const options: Options = { keys: ["enforcement"], walks: 20, steps: 20 };
