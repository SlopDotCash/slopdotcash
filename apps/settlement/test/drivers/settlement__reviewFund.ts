// spec/settlement/reviewFund.md, "Story: Pay a flat fee for each qualifying review decision"
import { Effect } from "effect";
import type { Driver, Options } from "../../gen/settlement__reviewFund.conformance.ts";
import type { Machine } from "../../gen/settlement__reviewFund.effect.vibe";
import type { Event, ReviewFundMonth } from "../../gen/settlement__reviewFund.ts";
import { fundMonth } from "../../src/reviewFund/store.vibe";
import { signedIn } from "../../src/sender.auth.vibe";

let funds = new Map<string, Machine.Shape>();

function fundOf(key: string): Machine.Shape {
  const found = funds.get(key);
  if (found !== undefined) return found;
  const made = Effect.runSync(fundMonth());
  funds.set(key, made);
  return made;
}

function outcome(sent: Effect.Effect<ReviewFundMonth, { readonly _tag: string }>) {
  const decided = Effect.catch(Effect.as(sent, "accepted" as const), (error) =>
    error._tag === "Rejected" || error._tag === "NotAnEvent" ? Effect.succeed("refused" as const) : Effect.die(error));
  return Effect.runSync(decided);
}

export const driver: Driver = {
  reset: () => {
    funds = new Map();
  },
  dispatch: (key, event: Event, by) => outcome(fundOf(key).send(event, signedIn(typeof by === "string" ? by : ""))),
  receive: (key, raw, by) => outcome(fundOf(key).receive(raw, signedIn(typeof by === "string" ? by : ""))),
  observe: (key) => Effect.runSync(fundOf(key).get()),
};

export const options: Options = { keys: ["pilot-a", "pilot-b"], walks: 25, steps: 16 };
