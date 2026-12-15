// spec/frontend/walletConsent.md, "Discovery offers announced and legacy providers and refuses conflicting ones"
import { afterEach, describe, expect, it, vi } from "vitest";
import { legacySolanaProviders } from "../src/wallets/core/injected.ts";

const provider = () => ({
  connect: async () => ({ publicKey: { toString: () => "11111111111111111111111111111111" } }),
  signMessage: async () => ({ signature: new Uint8Array() }),
});

describe("legacy Solana discovery", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("does not offer a window.solana value that cannot connect or sign", () => {
    vi.stubGlobal("window", { solana: {} });
    expect(legacySolanaProviders()).toEqual([]);
    vi.stubGlobal("window", { solana: { connect: async () => ({}) } });
    expect(legacySolanaProviders()).toEqual([]);
    vi.stubGlobal("window", { phantom: { solana: { signMessage: async () => ({}) } } });
    expect(legacySolanaProviders()).toEqual([]);
  });

  it("still offers a provider with connect and signMessage", () => {
    const phantom = provider();
    vi.stubGlobal("window", { phantom: { solana: phantom }, solana: phantom });
    expect(legacySolanaProviders()).toEqual([{ provider: phantom, name: "Phantom" }]);
    const solflare = { ...provider(), isSolflare: true };
    vi.stubGlobal("window", { solana: solflare });
    expect(legacySolanaProviders()).toEqual([{ provider: solflare, name: "Solflare" }]);
  });
});
