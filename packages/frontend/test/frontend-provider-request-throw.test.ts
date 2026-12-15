// spec/frontend/walletConsent.md, "Discovery offers announced and legacy providers and refuses conflicting ones"; spec/frontend/wallets.md, "A Solana wallet qualifies only with a solana chain, connect and sign-message features"; spec/frontend/wallets.md, "A prompt uses the selected provider object and refuses after an account or chain change"
import { describe, expect, it } from "vitest";
import { providerRequest } from "../src/wallets/core/injected.ts";
describe("provider request throw", () => {
  it("a provider throwing at once rejects, not throws", async () => {
    const provider = { request: () => { throw new Error("nope"); } } as never;
    await expect(providerRequest(provider, "eth_chainId", [])).rejects.toThrow("nope");
  });
  it("a provider answering still resolves", async () => {
    const provider = { request: async () => "0x1" } as never;
    await expect(providerRequest(provider, "eth_chainId", [])).resolves.toBe("0x1");
  });
});
