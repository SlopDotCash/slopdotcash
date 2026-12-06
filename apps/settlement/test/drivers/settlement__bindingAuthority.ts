// spec/settlement/bindingAuthority.md, "Story: Bind a destination with both the authority and the wallet"
import { Effect } from "effect";
import type { Driver, Options } from "../../gen/settlement__bindingAuthority.conformance.ts";
import type { Machine } from "../../gen/settlement__bindingAuthority.effect.vibe";
import type { Bindings, Event } from "../../gen/settlement__bindingAuthority.ts";
import { bindingAuthoritySession } from "../../src/journal/bindings.vibe";
import { signedIn } from "../../src/sender.auth.vibe";

let sessions = new Map<string, Machine.Shape>();

function sessionOf(key: string): Machine.Shape {
  const found = sessions.get(key);
  if (found !== undefined) return found;
  const made = Effect.runSync(bindingAuthoritySession());
  sessions.set(key, made);
  return made;
}

function outcome(sent: Effect.Effect<Bindings, { readonly _tag: string }>) {
  const decided = Effect.catch(Effect.as(sent, "accepted" as const), (error) =>
    error._tag === "Rejected" || error._tag === "NotAnEvent" ? Effect.succeed("refused" as const) : Effect.die(error));
  return Effect.runSync(decided);
}

export const driver: Driver = {
  reset: () => {
    sessions = new Map();
  },
  dispatch: (key, event: Event, by) => outcome(sessionOf(key).send(event, signedIn(typeof by === "string" ? by : ""))),
  receive: (key, raw, by) => outcome(sessionOf(key).receive(raw, signedIn(typeof by === "string" ? by : ""))),
  observe: (key) => Effect.runSync(sessionOf(key).get()),
};

export const options: Options = { keys: ["vault-a", "vault-b"], walks: 20, steps: 14 };
