// spec/points/workUnits.md, "Story: Value one logical work unit once"
import { Effect } from "effect";
import { effectDriver } from "vibestack/testing";
import type { Options } from "../../gen/points__workUnits.conformance.ts";
import type { Machine } from "../../gen/points__workUnits.effect.vibe";
import type { Event, Units } from "../../gen/points__workUnits.ts";
import { unitsLayer, unitsReceive, unitsSend, unitsState } from "../../src/score/merges.vibe";

const refused = () => Effect.succeed("refused" as const);
const outcome = <A, E extends { readonly _tag: string }>(sent: Effect.Effect<A, E, Machine>) =>
  sent.pipe(Effect.as("accepted" as const), Effect.catchTags({ Rejected: refused, NotAnEvent: refused }));

export const driver = effectDriver<Event, Units, Machine, never>(unitsLayer(), {
  dispatch: (_key, event) => outcome(unitsSend(event)),
  receive: (_key, raw) => outcome(unitsReceive(raw)),
  observe: () => unitsState(),
});

export const options: Options = { keys: ["units"] };
