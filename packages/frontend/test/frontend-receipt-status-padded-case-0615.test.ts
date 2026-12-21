// spec/settlement/ownerTransactions.md, "Only the exact finalized submitted transaction completes the request"
import { describe, expect, it } from "vitest";
import { receiptStatus } from "../src/wallets/owner/evmEvidence.ts";

describe("receipt status recording spelling", () => {
  it("reads a padded or differently-cased status the same as an ordinary one", () => {
    expect(receiptStatus(" 0X1 ")).toBe("success");
    expect(receiptStatus("0X0")).toBe("reverted");
    expect(receiptStatus("0x1")).toBe("success");
    expect(receiptStatus("0x0")).toBe("reverted");
  });

  it("still reads any other status as other", () => {
    expect(receiptStatus("0x2")).toBe("other");
    expect(receiptStatus("success")).toBe("other");
    expect(receiptStatus("   ")).toBe("other");
  });
});
