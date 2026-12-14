// spec/operations/escrowQualification.md, "Qualification requires launch, exact network and vault evidence, a reviewed plan, and current owner authorization"
import { describe, expect, it } from "vitest";
import { approvalKeys, reviewedEvmOf, reviewedSolanaOf } from "../src/qualification/escrow/registry.ts";

const evm = {
  network: "Base" as const,
  sourceCommit: "a",
  factory: "0x1",
  proxyCodeSha256: "x",
  vaultImplementation: "0x2",
  vaultImplementationCodeSha256: "y",
  factoryImplementation: "0x3",
  factoryImplementationCodeSha256: "z",
  authority: "0xAAA",
};
const solana = { network: "Solana" as const, program: "p", programSha256: "x", programLength: 1, authority: "Auth" };

describe("reviewed registry", () => {
  it("refuses a registry naming one network twice", () => {
    expect(reviewedEvmOf({ evm: [evm, { ...evm, authority: "0xBBB" }], solana: [] }, "Base")).toBeUndefined();
    expect(reviewedSolanaOf({ evm: [], solana: [solana, { ...solana, authority: "Other" }] }, "Solana")).toBeUndefined();
    expect(reviewedEvmOf({ evm: [evm], solana: [] }, "Base")?.authority).toBe("0xAAA");
    expect(approvalKeys({ evm: [evm, evm], solana: [solana, solana] })).toEqual({ evm: ["0xaaa"], solana: ["Auth"] });
  });
});
