// spec/security/cases.md, "A claimed link settles against GitHub when its reporter or a maintainer checks the receipt"
import { describe, expect, it } from "vitest";
import { advisoryGithubLine } from "../src/client/advisoryState.ts";
import { boundedFetch, outputTokens, screeningEndpoint, screeningModel, type WireGate } from "../src/qualification/screeningWire.ts";

describe("advisoryGithubLine", () => {
  it("maps known GitHub advisory states and closeOnGithub correctly", () => {
    expect(advisoryGithubLine({ githubState: "triage", receiptState: "duplicate", maintainer: true })).toEqual({
      label: "Open, in triage",
      closeOnGithub: true,
    });
    expect(advisoryGithubLine({ githubState: "published", receiptState: "duplicate", maintainer: true })).toEqual({
      label: "Published",
      closeOnGithub: false,
    });
  });

  it("returns null for unknown states including Object.prototype property names", () => {
    expect(advisoryGithubLine({ githubState: "toString", receiptState: "duplicate", maintainer: true })).toBeNull();
    expect(advisoryGithubLine({ githubState: "constructor", receiptState: "rejected", maintainer: false })).toBeNull();
    expect(advisoryGithubLine({ githubState: "__proto__", receiptState: null, maintainer: false })).toBeNull();
    expect(advisoryGithubLine({ githubState: "", receiptState: null, maintainer: false })).toBeNull();
  });
});

describe('screening wire budget gate (spec/security/screening.md, "The fixed private route treats missing and partial provider evidence as unavailable")', () => {
  it("stops before sending when the recorded spend is not a readable amount", async () => {
    const body = JSON.stringify({ model: screeningModel, max_tokens: outputTokens });
    for (const spent of [Number.NaN, -1]) {
      const gate: WireGate = { stop: undefined, sent: false };
      const send = () => Promise.resolve(new Response("{}"));
      await expect(boundedFetch(gate, false, spent, send)(screeningEndpoint, { method: "POST", body })).rejects.toThrow("total-over-budget");
      expect(gate.stop).toBe("total-over-budget");
      expect(gate.sent).toBe(false);
    }
  });
});
