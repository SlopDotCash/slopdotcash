import { describe, expect, it } from "vitest";
import { legacyEvmProviders } from "../src/wallets/core/injected.ts";

describe("legacyEvmProviders", () => {
  it(`offers the injected provider when its provider list is empty (spec/frontend/walletConsent.md, "Discovery offers announced and legacy providers and refuses conflicting ones")`, () => {
    const ethereum = { providers: [], isMetaMask: true, request: () => Promise.resolve(null) };
    (globalThis as { window?: unknown }).window = { ethereum };
    try {
      const found = legacyEvmProviders();
      expect(found).toHaveLength(1);
      expect(found[0]?.name).toBe("MetaMask");
      expect(found[0]?.provider).toBe(ethereum);
    } finally {
      delete (globalThis as { window?: unknown }).window;
    }
  });
});
