// spec/security/scanController.md, "Story: Dispatch a scan only for the deployed release of the branch head"; spec/security/scanController.md, "Story: Scan on an earlier release of the branch when no scanner input changed since"
import { Effect } from "effect";
import { effectDriver } from "vibestack/testing";
import type { Options } from "../../gen/security__scanController.conformance.ts";
import type { Machine } from "../../gen/security__scanController.effect.vibe";
import type { Controller, Event } from "../../gen/security__scanController.ts";
import { controllerLayer, controllerReceive, controllerSend, controllerState } from "../../src/programs/scan.vibe";

const refused = () => Effect.succeed("refused" as const);
const outcome = <A, E extends { readonly _tag: string }>(sent: Effect.Effect<A, E, Machine>) =>
  sent.pipe(Effect.as("accepted" as const), Effect.catchTags({ Rejected: refused, NotAnEvent: refused }));

export const driver = effectDriver<Event, Controller, Machine, never>(controllerLayer(), {
  dispatch: (_key, event) => outcome(controllerSend(event)),
  receive: (_key, raw) => outcome(controllerReceive(raw)),
  observe: () => controllerState(),
});

export const options: Options = { keys: ["controller"] };
