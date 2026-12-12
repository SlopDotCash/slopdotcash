// spec/security/privacy.md, "Story: Read only authorized retained evidence"
import { Effect } from "effect";
import type { Driver, Options } from "../../gen/security__privacy.conformance.ts";
import type { Event, ReadAccess } from "../../gen/security__privacy.ts";
import { privacyReceive, privacyRun, privacySend } from "../../src/privacy/reads.vibe";

type Run = Effect.Success<ReturnType<typeof privacyRun>>;

const runs = new Map<string, Run>();

async function runOf(key: string): Promise<Run> {
  const found = runs.get(key);
  if (found !== undefined) return found;
  const made = await Effect.runPromise(privacyRun());
  runs.set(key, made);
  return made;
}

async function outcome(sent: Effect.Effect<ReadAccess, unknown>): Promise<"accepted" | "refused"> {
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
  dispatch: async (key, event: Event, by) => outcome(privacySend(await runOf(key), event, Number(by ?? 0))),
  receive: async (key, raw, by) => outcome(privacyReceive(await runOf(key), raw, Number(by ?? 0))),
  observe: async (key) => Effect.runPromise((await runOf(key)).get()),
};

export const options: Options = { keys: ["privacy"], walks: 20, steps: 20 };
