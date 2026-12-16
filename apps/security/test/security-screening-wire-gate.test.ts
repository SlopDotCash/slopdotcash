// spec/security/screening.md, "The fixed private route treats missing and partial provider evidence as unavailable"
import { describe, expect, it } from "vitest";
import { type WireGate, boundedFetch, outputTokens, screeningEndpoint, screeningModel } from "../src/qualification/screeningWire.ts";

describe("boundedFetch gate", () => {
  it('sends only one of two concurrent valid requests through one gate (spec/security/screening.md, "The fixed private route treats missing and partial provider evidence as unavailable")', async () => {
    const gate: WireGate = { stop: undefined, sent: false };
    let sends = 0;
    const send = (async () => {
      sends += 1;
      return Response.json({ ok: true });
    }) as typeof fetch;
    const bounded = boundedFetch(gate, false, 0, send);
    const request = () =>
      bounded(screeningEndpoint, {
        method: "POST",
        body: JSON.stringify({ model: screeningModel, max_tokens: outputTokens }),
      });
    const outcomes = await Promise.allSettled([request(), request()]);
    expect(sends).toBe(1);
    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    expect(outcomes.filter((outcome) => outcome.status === "rejected")).toHaveLength(1);
    expect(gate.sent).toBe(true);
    expect(gate.stop).toBe("request-bound");
  });
});
