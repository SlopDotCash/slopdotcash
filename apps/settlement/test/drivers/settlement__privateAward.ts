// spec/settlement/privateAward.md, "A vault-backed award reserves its bounty vault in the same step"
import { Effect } from "effect";
import type { Driver, Options } from "../../gen/settlement__privateAward.conformance.ts";
import type { Machine } from "../../gen/settlement__privateAward.effect.vibe";
import type { Event, PrivateAward } from "../../gen/settlement__privateAward.ts";
import { privateAwardSession } from "../../src/securityScope/settlement.vibe";
import { signedIn } from "../../src/sender.auth.vibe";

let sessions = new Map<string, Machine.Shape>();

function sessionOf(key: string): Machine.Shape {
  const found = sessions.get(key);
  if (found !== undefined) return found;
  const made = Effect.runSync(privateAwardSession());
  sessions.set(key, made);
  return made;
}

function outcome(sent: Effect.Effect<PrivateAward, { readonly _tag: string }>) {
  const decided = Effect.catch(Effect.as(sent, "accepted" as const), (error) =>
    error._tag === "Rejected" || error._tag === "NotAnEvent" ? Effect.succeed("refused" as const) : Effect.die(error));
  return Effect.runSync(decided);
}

export const driver: Driver = {
  reset: () => {
    sessions = new Map();
  },
  dispatch: (key, event: Event, by) => outcome(sessionOf(key).send(event, signedIn(typeof by === "number" ? by : 0))),
  receive: (key, raw, by) => outcome(sessionOf(key).receive(raw, signedIn(typeof by === "number" ? by : 0))),
  observe: (key) => Effect.runSync(sessionOf(key).get()),
};

export const options: Options = { keys: ["case-a", "case-b"], walks: 20, steps: 14 };
