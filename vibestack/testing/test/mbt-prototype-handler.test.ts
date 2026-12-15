import { describe, expect, it } from "vitest";
import { runModel } from "../mbt.ts";

describe("runModel", () => {
  it("an event named like a prototype member with no handler is refused, not handled by the prototype", async () => {
    type State = { count: number };
    type Event = { type: "toString" };
    const oracle = {
      initial: { count: 0 } as State,
      enabled: () => true,
      step: (state: State) => ({ count: state.count + 1 }),
      parseState: (raw: unknown): State | undefined =>
        raw && typeof raw === "object" && Number.isSafeInteger((raw as Record<string, unknown>).count)
          ? { count: (raw as Record<string, unknown>).count as number }
          : undefined,
      parseEvent: (raw: unknown): Event | undefined =>
        raw && typeof raw === "object" && (raw as Record<string, unknown>).type === "toString"
          ? { type: "toString" }
          : undefined,
    };
    await expect(
      runModel(oracle, {
        setup: () => undefined,
        events: {} as never,
        assertState: () => {},
      }, { events: [{ type: "toString" }] }),
    ).rejects.toThrow(/No handler registered for event type "toString"/);
  });
});
