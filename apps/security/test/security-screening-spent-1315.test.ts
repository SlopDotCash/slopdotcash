// spec/security/screening.md, "The fixed private route treats missing and partial provider evidence as unavailable"
import { describe, expect, it } from "vitest";
import { boundedFetch, maximumMicroUsd, outputTokens, screeningEndpoint, screeningModel, totalMaximumMicroUsd, type WireGate } from "../src/qualification/screeningWire.ts";

const body = JSON.stringify({ model: screeningModel, max_tokens: outputTokens });

async function attempt(spentMicroUsd: number) {
  const gate: WireGate = { stop: undefined, sent: false };
  let calls = 0;
  const send = (async () => {
    calls += 1;
    return new Response("ok");
  }) as typeof fetch;
  const run = boundedFetch(gate, false, spentMicroUsd, send);
  let error: unknown;
  try {
    await run(screeningEndpoint, { method: "POST", body });
  } catch (caught) {
    error = caught;
  }
  return { gate, calls, error };
}

describe("screening total budget gate", () => {
  it("stops before sending when the recorded spend cannot be read", async () => {
    for (const spent of [Number.NaN, Number.POSITIVE_INFINITY, -1]) {
      const { gate, calls, error } = await attempt(spent);
      expect(error).toBeInstanceOf(Error);
      expect(gate.stop).toBe("total-over-budget");
      expect(gate.sent).toBe(false);
      expect(calls).toBe(0);
    }
  });

  it("still sends at exactly the total budget and stops above it", async () => {
    const atBudget = await attempt(totalMaximumMicroUsd - maximumMicroUsd);
    expect(atBudget.error).toBeUndefined();
    expect(atBudget.calls).toBe(1);
    const overBudget = await attempt(totalMaximumMicroUsd - maximumMicroUsd + 1);
    expect(overBudget.gate.stop).toBe("total-over-budget");
    expect(overBudget.calls).toBe(0);
  });
});
