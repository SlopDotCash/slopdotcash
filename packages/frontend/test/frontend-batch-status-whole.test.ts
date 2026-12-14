// spec/frontend/batchedDeposit.md, "Wallet references identify later lookups and uncertainty preserves the intent"
import { describe, expect, it } from "vitest";
import { batchStatus } from "../src/wallets/owner/ownerDecisions.ts";

describe("batch status", () => {
  it("treats only whole statuses as pending or not-sent", () => {
    expect(batchStatus(100.5)).toBe("partial");
    expect(batchStatus(400.5)).toBe("partial");
    expect(batchStatus(Number.NaN)).toBe("partial");
    expect(batchStatus(Number.POSITIVE_INFINITY)).toBe("partial");
    expect(batchStatus(150)).toBe("pending");
    expect(batchStatus(400)).toBe("notSent");
    expect(batchStatus(200)).toBe("landed");
  });
});
