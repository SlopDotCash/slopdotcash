import { Effect, Layer } from "effect";
import { describe, expect, it } from "vitest";
import { effectDriver } from "../conformance.ts";

describe("effectDriver reset", () => {
  it("a throwing finalizer does not leave the disposed runtime in place", async () => {
    let built = 0;
    const layer = Layer.effectDiscard(Effect.acquireRelease(
      Effect.sync(() => { built += 1; }),
      () => built === 1 ? Effect.die(new Error("finalizer failed")) : Effect.void,
    ));
    const driver = effectDriver(layer, {
      dispatch: () => Effect.succeed("accepted" as never),
      observe: () => Effect.succeed(built),
    });
    expect(await driver.observe("a")).toBe(1);
    await expect(driver.reset()).rejects.toThrow();
    expect(await driver.observe("a")).toBe(2);
    await driver[Symbol.asyncDispose]();
  });
});
