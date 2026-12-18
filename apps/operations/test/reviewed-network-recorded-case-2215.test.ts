// spec/operations/escrowQualification.md, "Qualification requires launch, exact network and vault evidence, a reviewed plan, and current owner authorization"
import { describe, expect, it } from "vitest";
import { type Registry, reviewedEvmOf, reviewedSolanaOf } from "../src/qualification/escrow/registry.ts";

const registry: Registry = {
  evm: [
    {
      network: "Base",
      sourceCommit: "abc",
      factory: "0x0000000000000000000000000000000000000001",
      proxyCodeSha256: "",
      vaultImplementation: "",
      vaultImplementationCodeSha256: "",
      factoryImplementation: "",
      factoryImplementationCodeSha256: "",
      authority: "",
    },
  ],
  solana: [{ network: "Solana", program: "program", programSha256: "", programLength: 1, authority: "" }],
};

describe("reviewed registry lookup", () => {
  it("matches a network named with capitals or surrounding space", () => {
    expect(reviewedEvmOf(registry, " base ")?.network).toBe("Base");
    expect(reviewedEvmOf(registry, "BASE")?.network).toBe("Base");
    expect(reviewedSolanaOf(registry, " SOLANA ")?.network).toBe("Solana");
  });

  it("still refuses a different network name", () => {
    expect(reviewedEvmOf(registry, "base-mainnet")).toBeUndefined();
    expect(reviewedSolanaOf(registry, "solana-mainnet")).toBeUndefined();
    expect(reviewedEvmOf(registry, "")).toBeUndefined();
  });
});
