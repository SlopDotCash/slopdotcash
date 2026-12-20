// spec/frontend/walletConsent.md, "The prepared and signed bytes must equal the server's message before posting"
import { describe, expect, it } from "vitest";
import { withAttesterSignature } from "../src/wallets/core/bindingPlan.ts";

const citation = 'spec/frontend/walletConsent.md, "The prepared and signed bytes must equal the server\'s message before posting"';

describe("withAttesterSignature", () => {
  it(`a wire too short for the attester slot is returned at its own length, not thrown (${citation})`, () => {
    const signature = new Uint8Array(64).fill(7);
    for (const length of [0, 1, 10, 64]) {
      const wire = new Uint8Array(length).fill(2);
      const out = withAttesterSignature(wire, signature);
      expect(out.length).toBe(length);
      if (length > 0) expect(out[0]).toBe(2);
      if (length > 1) expect(out[1]).toBe(7);
    }
  });

  it(`a full wire takes the whole 64-byte attester signature at offset 1 (${citation})`, () => {
    const wire = new Uint8Array(129).fill(2);
    const signature = Uint8Array.from({ length: 64 }, (_, index) => index + 1);
    const out = withAttesterSignature(wire, signature);
    expect(out[0]).toBe(2);
    expect([...out.slice(1, 65)]).toEqual([...signature]);
    expect(out[65]).toBe(2);
    expect(wire[1]).toBe(2);
  });
});
