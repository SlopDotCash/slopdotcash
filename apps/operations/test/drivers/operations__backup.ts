// spec/operations/backup.md, "Story: Complete one verifiable backup cycle at a time"; spec/operations/backup.md, "Story: Retire a storage generation only after every reserved target is marked and recorded"
import { Cause, Exit, type Layer, ManagedRuntime } from "effect";
import type { Driver, Options } from "../../gen/operations__backup.conformance.ts";
import type { Backup, Event } from "../../gen/operations__backup.ts";
import { heldCycle, observed, sent } from "../../src/backup/cycle.vibe";

type BackupRuntime = ManagedRuntime.ManagedRuntime<ReturnType<typeof heldCycle> extends Layer.Layer<infer R> ? R : never, never>;

const runtimes = new Map<string, BackupRuntime>();

function runtimeOf(key: string): BackupRuntime {
  const existing = runtimes.get(key);
  if (existing !== undefined) return existing;
  const created = ManagedRuntime.make(heldCycle());
  runtimes.set(key, created);
  return created;
}

async function clearAll() {
  for (const rt of runtimes.values()) {
    await rt.dispose();
  }
  runtimes.clear();
}

export const driver: Driver & AsyncDisposable = {
  reset: () => clearAll(),
  dispatch: async (key, event: Event, by) => {
    const rt = runtimeOf(key);
    const exit = await rt.runPromiseExit(sent(event, typeof by === "string" ? by : ""));
    if (Exit.isSuccess(exit)) return "accepted";
    const cause = Cause.squash(exit.cause);
    if (typeof cause === "object" && cause !== null && "_tag" in cause && cause._tag === "Rejected") return "refused";
    throw cause;
  },
  observe: (key): Promise<Backup> => runtimeOf(key).runPromise(observed()),
  [Symbol.asyncDispose]: () => clearAll(),
};

export const options: Options = { keys: ["backup"], walks: 10, steps: 20 };
