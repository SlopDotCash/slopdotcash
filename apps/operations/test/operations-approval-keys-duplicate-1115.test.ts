// spec/operations/escrowQualification.md, "Qualification requires launch, exact network and vault evidence, a reviewed plan, and current owner authorization"
import { describe, expect, it } from "vitest";
import { approvalKeys, type Registry } from "../src/qualification/escrow/registry.ts";

describe("approval keys", () => {
  it("lists an authority shared across networks once, in first-seen order", () => {
    const registry = {
      evm: [{ authority: "0xABC" }, { authority: "0xdef" }, { authority: "0xabc" }],
      solana: [{ authority: "Auth1" }, { authority: "Auth1" }, { authority: "Auth2" }],
    } as unknown as Registry;
    expect(approvalKeys(registry)).toEqual({ evm: ["0xabc", "0xdef"], solana: ["Auth1", "Auth2"] });
  });
});
