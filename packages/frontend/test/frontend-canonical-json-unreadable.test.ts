// spec/frontend/walletConsent.md, "The prepared and signed bytes must equal the server's message before posting"; spec/backend/bindingConsent.md, "EVM consent names one registered deployment, the authorized claim and an expected version"; spec/backend/bindingConsent.md, "A Solana binding is one half-signed transaction per generation that only the wallet slot completes"
import { describe, expect, it } from "vitest";
import { canonicalJson } from "../src/wallets/core/bindingPlan.ts";
describe("canonical json unreadable", () => {
  it("a value JSON cannot read reads as empty, not a throw", () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(canonicalJson(circular)).toBe("");
    expect(canonicalJson(1n)).toBe("");
  });
  it("a readable value still writes", () => {
    expect(canonicalJson({ a: 1 })).toBe('{"a":1}');
    expect(canonicalJson(undefined)).toBe("");
  });
});
