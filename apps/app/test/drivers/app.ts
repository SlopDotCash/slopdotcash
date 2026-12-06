import { Effect } from "effect";
import { effectDriver } from "vibestack/testing";
import type { Options } from "../../gen/app.conformance.ts";
import type { Machine } from "../../gen/app.effect.vibe";
import type { Event, Shell } from "../../gen/app.ts";
import { current, opened, routes } from "../../src/routes.vibe";

const receive = (_key: string, input: unknown) =>
  opened(input).pipe(
    Effect.as("accepted" as const),
    Effect.catchTags({ Rejected: () => Effect.succeed("refused" as const), NotAnEvent: () => Effect.succeed("refused" as const) }),
  );

export const driver = effectDriver<Event, Shell, Machine, unknown>(routes, {
  dispatch: receive,
  receive,
  observe: current,
});

export const options: Options<Shell> = { keys: ["page"] };
