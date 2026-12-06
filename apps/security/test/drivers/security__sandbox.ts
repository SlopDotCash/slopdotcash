// spec/security/sandbox.md, "Story: Execute one verified artifact in isolation and always destroy the sandbox"; spec/security/sandbox.md, "The digest check and the isolation profile precede execution"; spec/security/sandbox.md, "An execution ends executed, not executable or at a limit"; spec/security/sandbox.md, "Every request destroys its sandbox, and a cleanup failure never completes"
import { Effect } from "effect";
import type { Driver, Options } from "../../gen/security__sandbox.conformance.ts";
import type { Event, Sandbox } from "../../gen/security__sandbox.ts";
import { profileOf } from "../../src/sandbox/container.vibe";
import { sandboxSession } from "../../src/sandbox/run.vibe";

type Run = Effect.Success<ReturnType<typeof sandboxSession>>;

const runs = new Map<string, Run>();

async function runOf(key: string): Promise<Run> {
  const existing = runs.get(key);
  if (existing !== undefined) return existing;
  const created = await Effect.runPromise(sandboxSession());
  runs.set(key, created);
  return created;
}

async function outcome(sent: Effect.Effect<Sandbox, unknown>): Promise<"accepted" | "refused"> {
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
  dispatch: async (key, event: Event) => {
    const run = await runOf(key);
    if (event.type === "isolate") {
      const normalized = profileOf(
        { enableInternet: !event.profile.internetDisabled, envVars: event.profile.secretsProvided ? { SECRET: "1" } : {} },
        event.profile.filterLoaded,
      );
      return outcome(run.send({ type: "isolate", profile: normalized }));
    }
    return outcome(run.send(event));
  },
  receive: async (key, raw) => outcome((await runOf(key)).receive(raw)),
  observe: async (key) => Effect.runPromise((await runOf(key)).get()),
};

export const options: Options = { keys: ["sandbox"], walks: 20, steps: 12 };
