// spec/points/penalties.md, "Story: Debit an eligible author once per pull request"; spec/points/penalties.md, "Story: Standing is recomputed from the bucket, and frozen rewards never change"
import { Effect } from "effect";
import { effectDriver } from "vibestack/testing";
import type { Options } from "../../gen/points__penalties.conformance.ts";
import type { Machine } from "../../gen/points__penalties.effect.vibe";
import type { Event, Penalties } from "../../gen/points__penalties.ts";
import { penaltiesLayer, penaltiesReceive, penaltiesSend, penaltiesState } from "../../src/score/penalties.vibe";

const refused = () => Effect.succeed("refused" as const);
const outcome = <A, E extends { readonly _tag: string }>(sent: Effect.Effect<A, E, Machine>) =>
  sent.pipe(Effect.as("accepted" as const), Effect.catchTags({ Rejected: refused, NotAnEvent: refused }));

export const driver = effectDriver<Event, Penalties, Machine, never>(penaltiesLayer(), {
  dispatch: (_key, event) => outcome(penaltiesSend(event)),
  receive: (_key, raw) => outcome(penaltiesReceive(raw)),
  observe: () => penaltiesState(),
});

export const options: Options = { keys: ["penalties"] };
