// spec/security/screening.md, "The fixed private route treats missing and partial provider evidence as unavailable"
import { describe, expect, it } from "vitest";
import { boundedFetch, outputTokens, screeningEndpoint, screeningModel, type WireGate } from "../src/qualification/screeningWire.ts";

const body = JSON.stringify({ model: screeningModel, max_tokens: outputTokens });

function harness() {
  const gate: WireGate = { stop: undefined, sent: false };
  let calls = 0;
  const send = (async () => {
    calls += 1;
    return new Response("ok");
  }) as typeof fetch;
  return { gate, run: boundedFetch(gate, false, 0, send), calls: () => calls };
}

describe("screening wire gate", () => {
  it("sends only one of two concurrent requests through one gate", async () => {
    const { gate, run, calls } = harness();
    const first = run(screeningEndpoint, { method: "POST", body });
    const second = run(screeningEndpoint, { method: "POST", body });
    await expect(second).rejects.toThrow("request-bound");
    await expect(first).resolves.toBeInstanceOf(Response);
    expect(calls()).toBe(1);
    expect(gate.sent).toBe(true);
    expect(gate.stop).toBeUndefined();
  });

  it("releases the gate when a request is refused before sending", async () => {
    const { gate, run, calls } = harness();
    await expect(run(screeningEndpoint, { method: "POST", body: "{}" })).rejects.toThrow("request-bound");
    expect(gate.sent).toBe(false);
    await expect(run(screeningEndpoint, { method: "POST", body })).resolves.toBeInstanceOf(Response);
    expect(calls()).toBe(1);
    expect(gate.sent).toBe(true);
  });
});
