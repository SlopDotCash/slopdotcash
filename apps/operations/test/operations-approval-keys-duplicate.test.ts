import { describe, expect, it } from "vitest";
import { approvalKeys, type Registry } from "../src/qualification/escrow/registry.ts";
const evm = (authority: string) => ({ network: "Base" as const, sourceCommit: "a", factory: "0x1", proxyCodeSha256: "b", vaultImplementation: "0x2", vaultImplementationCodeSha256: "c", factoryImplementation: "0x3", factoryImplementationCodeSha256: "d", authority });
const solana = (authority: string) => ({ network: "Solana" as const, program: "p", programSha256: "e", programLength: 1, authority });
describe("approval keys", () => {
  it("a repeated or blank authority names one key or none", () => {
    const registry: Registry = { evm: [evm("0xABC"), evm("0xabc"), evm("  ")], solana: [solana("Key1"), solana("Key1"), solana("")] };
    expect(approvalKeys(registry)).toEqual({ evm: ["0xabc"], solana: ["Key1"] });
  });
  it("distinct authorities still name their keys", () => {
    const registry: Registry = { evm: [evm("0xABC"), evm("0xDEF")], solana: [solana("Key1")] };
    expect(approvalKeys(registry)).toEqual({ evm: ["0xabc", "0xdef"], solana: ["Key1"] });
  });
});
