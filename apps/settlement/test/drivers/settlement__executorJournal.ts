// spec/settlement/executorJournal.md, "Story: Keep one exact-byte attempt per monthly step until finalized evidence settles or retires it"
import { Effect } from "effect";
import type { Driver, Options } from "../../gen/settlement__executorJournal.conformance.ts";
import type { Machine } from "../../gen/settlement__executorJournal.effect.vibe";
import type { Event, Journal } from "../../gen/settlement__executorJournal.ts";
import { executorJournalSession } from "../../src/keeper/monthly.vibe";

let sessions = new Map<string, Machine.Shape>();

function sessionOf(key: string): Machine.Shape {
  const found = sessions.get(key);
  if (found !== undefined) return found;
  const made = Effect.runSync(executorJournalSession());
  sessions.set(key, made);
  return made;
}

function outcome(sent: Effect.Effect<Journal, { readonly _tag: string }>) {
  const decided = Effect.catch(Effect.as(sent, "accepted" as const), (error) =>
    error._tag === "Rejected" || error._tag === "NotAnEvent" ? Effect.succeed("refused" as const) : Effect.die(error));
  return Effect.runSync(decided);
}

export const driver: Driver = {
  reset: () => {
    sessions = new Map();
  },
  dispatch: (key, event: Event) => outcome(sessionOf(key).send(event)),
  receive: (key, raw) => outcome(sessionOf(key).receive(raw)),
  observe: (key) => Effect.runSync(sessionOf(key).get()),
};

export const options: Options = { keys: ["executor-a", "executor-b"], walks: 20, steps: 14 };
