// spec/security/screening.md, "The fixed private route treats missing and partial provider evidence as unavailable"
import { describe, expect, it } from "vitest";
import { boundedFetch, outputTokens, screeningEndpoint, screeningModel, type WireGate } from "../src/qualification/screeningWire.ts";

describe("boundedFetch", () => {
  it("admits one concurrent screening request through one gate", async () => {
    const gate: WireGate = { stop: undefined, sent: false };
    let sends = 0;
    const send = (() => {
      sends += 1;
      return Promise.resolve(Response.json({ ok: true }));
    }) as typeof fetch;
    const fetchBounded = boundedFetch(gate, false, 0, send);
    const body = JSON.stringify({ model: screeningModel, max_tokens: outputTokens });
    const results = await Promise.allSettled([
      fetchBounded(screeningEndpoint, { method: "POST", body }),
      fetchBounded(screeningEndpoint, { method: "POST", body }),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect(sends).toBe(1);
    expect(gate.sent).toBe(true);
  });
});
