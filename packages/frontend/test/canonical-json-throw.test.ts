// spec/frontend/walletConsent.md, "The prepared and signed bytes must equal the server's message before posting"
import { describe, expect, it } from "vitest";
import { canonicalJson } from "../src/wallets/core/bindingPlan.ts";

describe("canonical JSON", () => {
  it("returns empty text instead of throwing on circular or bigint values", () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(canonicalJson(circular)).toBe("");
    expect(canonicalJson({ amount: 1n })).toBe("");
    expect(canonicalJson({ amount: 1 })).toBe('{"amount":1}');
  });
});
