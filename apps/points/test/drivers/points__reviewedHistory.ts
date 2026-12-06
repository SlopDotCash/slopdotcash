// spec/points/reviewedHistory.md, "Story: Apply a reviewed historical packet only as the owner reviewed it"
import { Effect } from "effect";
import { effectDriver } from "vibestack/testing";
import type { Options } from "../../gen/points__reviewedHistory.conformance.ts";
import type { Machine } from "../../gen/points__reviewedHistory.effect.vibe";
import type { Binding, Event } from "../../gen/points__reviewedHistory.ts";
import { bindingLayer, bindingReceive, bindingSend, bindingState } from "../../src/corrections/reviewed/reconstruct.vibe";

const refused = () => Effect.succeed("refused" as const);
const outcome = <A, E extends { readonly _tag: string }>(sent: Effect.Effect<A, E, Machine>) =>
  sent.pipe(Effect.as("accepted" as const), Effect.catchTags({ Rejected: refused, NotAnEvent: refused }));

export const driver = effectDriver<Event, Binding, Machine, never>(bindingLayer(), {
  dispatch: (_key, event) => outcome(bindingSend(event)),
  receive: (_key, raw) => outcome(bindingReceive(raw)),
  observe: () => bindingState(),
});

export const options: Options = { keys: ["binding"] };
