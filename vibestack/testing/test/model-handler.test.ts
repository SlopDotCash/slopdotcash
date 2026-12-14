import { describe, expect, it } from "vitest";
import { runModel } from "../mbt.ts";

const oracle = {
  initial: { count: 0 },
  enabled: () => true,
  step: (state: { count: number }) => state,
  parseState: (raw: unknown) =>
    raw && typeof raw === "object" && Number.isSafeInteger((raw as { count?: unknown }).count)
      ? { count: (raw as { count: number }).count }
      : undefined,
  parseEvent: (raw: unknown) =>
    raw && typeof raw === "object" && (raw as { type?: unknown }).type === "toString" ? { type: "toString" as const } : undefined,
};

describe("runModel handlers", () => {
  it("needs a handler of its own for an event named toString", async () => {
    await expect(
      runModel(oracle, { setup: () => undefined, events: {} as never, assertState: () => {} }, { events: [{ type: "toString" }] }),
    ).rejects.toThrow(/No handler registered for event type "toString"/);
  });

  it("runs an own toString handler", async () => {
    let ran = 0;
    const report = await runModel(
      oracle,
      { setup: () => undefined, events: { toString: () => { ran++; } }, assertState: () => {} },
      { events: [{ type: "toString" }] },
    );
    expect(ran).toBeGreaterThan(0);
    expect(report.steps).toBeGreaterThan(0);
  });
});
