// spec/settlement/attesterActivation.md, "Story: Execute mainnet payouts only on networks whose qualified lane is activated"
import { Effect } from "effect";
import type { Driver, Options } from "../../gen/settlement__attesterActivation.conformance.ts";
import type { Activation, Event } from "../../gen/settlement__attesterActivation.ts";
import { activationSession } from "../../src/programs/readiness.vibe";

type Session = Effect.Success<ReturnType<typeof activationSession>>;

let sessions = new Map<string, Session>();

function sessionOf(key: string): Session {
  const found = sessions.get(key);
  if (found !== undefined) return found;
  const made = Effect.runSync(activationSession());
  sessions.set(key, made);
  return made;
}

function outcome(sent: Effect.Effect<Activation, { readonly _tag: string }>) {
  const decided = Effect.catch(Effect.as(sent, "accepted" as const), (error) =>
    error._tag === "Rejected" || error._tag === "NotAnEvent" || error._tag === "NotASender"
      ? Effect.succeed("refused" as const)
      : Effect.die(error));
  return Effect.runSync(decided);
}

export const driver: Driver = {
  reset: () => {
    sessions = new Map();
  },
  dispatch: (key, event: Event, by) => outcome(sessionOf(key).send(event, by)),
  receive: (key, raw, by) => outcome(sessionOf(key).receive(raw, by)),
  observe: (key) => Effect.runSync(sessionOf(key).get()),
};

export const options: Options = { keys: ["mainnet", "other"], walks: 20, steps: 14 };
