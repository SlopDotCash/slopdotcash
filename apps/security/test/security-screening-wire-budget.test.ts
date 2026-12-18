// spec/security/screening.md, "The fixed private route treats missing and partial provider evidence as unavailable"
import { describe, expect, it } from "vitest";
import { boundedFetch, outputTokens, screeningEndpoint, screeningModel, type WireGate } from "../src/qualification/screeningWire.ts";

describe("boundedFetch total budget gate", () => {
  it("stops before sending when the spent total is not a usable amount", async () => {
    for (const spentMicroUsd of [Number.NaN, -1, Number.POSITIVE_INFINITY]) {
      const gate: WireGate = { stop: undefined, sent: false };
      let sends = 0;
      const send = (async () => {
        sends += 1;
        return new Response("{}");
      }) as typeof fetch;
      const bounded = boundedFetch(gate, false, spentMicroUsd, send);
      await expect(
        bounded(screeningEndpoint, {
          method: "POST",
          body: JSON.stringify({ model: screeningModel, max_tokens: outputTokens }),
        }),
      ).rejects.toThrow("total-over-budget");
      expect(gate.stop).toBe("total-over-budget");
      expect(sends).toBe(0);
    }
  });
});
