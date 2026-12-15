import { describe, expect, it } from "vitest";
import { runModel } from "../mbt.ts";

describe("runModel", () => {
  it("an event named toString with no handler is reported, not run as the prototype", async () => {
    const oracle = {
      initial: { n: 0 },
      enabled: () => true,
      step: (state: { n: number }) => ({ n: state.n + 1 }),
      parseState: (raw: unknown) => raw as { n: number },
      parseEvent: (raw: unknown) => raw as { type: string },
    };
    const adapter = {
      setup: () => ({}),
      events: {},
      assertState: () => {},
    };
    await expect(runModel(oracle as never, adapter as never, { events: [{ type: "toString" }] as never }))
      .rejects.toThrow('No handler registered for event type "toString"');
  });
});
