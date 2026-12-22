// spec/fees/conversion.md, "An unknown send is rebroadcast unchanged; only proven expiry retires it"
import { describe, expect, it } from "vitest";
import { containsExpirySignature, expiryTraversalStep, matchingExpiryCoverage } from "../src/kernels/expiryCoverage.ts";

const history = { complete: true, blocks: 2, txId: "tx1", blockhash: "hash1", blockhashSlot: 10, tipSlot: 12, tipHash: "tip1", digest: "digest1" };

describe("expiry coverage recording spelling", () => {
  it("names a padded expiry coverage the same as an ordinary one", () => {
    expect(matchingExpiryCoverage(
      { kind: " Present ", history: { ...history, txId: " tx1 ", blockhash: " hash1 ", tipHash: " tip1 ", digest: " digest1 " } } as never,
      { kind: "present", history },
    )).toBe(true);
    expect(containsExpirySignature([" other ", " tx1 "], "tx1")).toBe(true);
    expect(expiryTraversalStep("tx1", " hash1 ", 10, 10, " hash1 ", { blockhash: " hash1 ", previousBlockhash: " prev ", parentSlot: 9, signatures: [] }))
      .toEqual({ kind: "complete", nextSlot: 10, expectedHash: "hash1" });
    expect(expiryTraversalStep("tx1", "hash1", 10, 12, " hash2 ", { blockhash: "hash2", previousBlockhash: " prev ", parentSlot: 11, signatures: [] }))
      .toEqual({ kind: "advance", nextSlot: 11, expectedHash: "prev" });
  });

  it("still names an ordinary expiry coverage as before", () => {
    expect(matchingExpiryCoverage({ kind: "present", history }, { kind: "present", history })).toBe(true);
    expect(matchingExpiryCoverage({ kind: "missing" }, { kind: "present", history })).toBe(false);
    expect(containsExpirySignature(["tx1"], "tx2")).toBe(false);
    expect(expiryTraversalStep("tx1", "hash1", 10, 10, "hash1", { blockhash: "hash1", previousBlockhash: "prev", parentSlot: 9, signatures: ["tx1"] }).kind).toBe("refused");
  });
});
