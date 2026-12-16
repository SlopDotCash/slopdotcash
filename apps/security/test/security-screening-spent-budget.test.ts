import { describe, expect, it, vi } from "vitest";
import { boundedFetch, maximumMicroUsd, priceBoundMicroUsd, screeningEndpoint, screeningModel, type WireGate } from "../src/qualification/screeningWire.ts";
describe("screening spent budget", () => {
  it("an unmeasurable spent amount sends nothing", async () => {
    const gate: WireGate = { stop: undefined, sent: false };
    const send = vi.fn(async () => new Response("{}"));
    const body = JSON.stringify({ model: screeningModel, max_tokens: 1024 });
    await expect(boundedFetch(gate, false, Number.NaN, send as typeof fetch)(screeningEndpoint, { method: "POST", body })).rejects.toThrow("total-over-budget");
    expect(gate.stop).toBe("total-over-budget");
    expect(send).not.toHaveBeenCalled();
    expect(priceBoundMicroUsd(1.5)).toBeGreaterThan(maximumMicroUsd);
  });
  it("a measurable price bound still reads", () => {
    expect(priceBoundMicroUsd(0)).toBe(10240);
  });
});
