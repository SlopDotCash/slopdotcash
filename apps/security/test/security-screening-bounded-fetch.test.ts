import { describe, expect, it } from "vitest";
import { boundedFetch, outputTokens, screeningEndpoint, screeningModel, type WireGate } from "../src/qualification/screeningWire.ts";

const body = JSON.stringify({ model: screeningModel, max_tokens: outputTokens });
const request = () => new Request(screeningEndpoint, { method: "POST", body });

describe("boundedFetch", () => {
  it('admits only one of two concurrent requests on one gate, and a stopped attempt leaves the gate usable (spec/security/screening.md, "The fixed private route treats missing and partial provider evidence as unavailable")', async () => {
    let sends = 0;
    const send = (async () => {
      sends += 1;
      await new Promise((resolve) => setTimeout(resolve, 10));
      return new Response("ok");
    }) as typeof fetch;

    const gate: WireGate = { stop: undefined, sent: false };
    const call = boundedFetch(gate, false, 0, send);
    const results = await Promise.allSettled([call(request()), call(request())]);
    expect(sends).toBe(1);
    expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);

    const retryGate: WireGate = { stop: undefined, sent: false };
    await expect(boundedFetch(retryGate, true, 0, send)(request())).rejects.toThrow("dry-run");
    await expect(boundedFetch(retryGate, false, 0, send)(request())).resolves.toBeInstanceOf(Response);
    expect(sends).toBe(2);
  });
});
