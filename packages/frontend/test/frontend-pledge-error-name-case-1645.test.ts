import { describe, expect, it } from "vitest";
import { contractError } from "../src/wallets/owner/pledgeRefusals.ts";

const pledgeTooLow = { name: "PledgeTooLow", selector: "0x12345678" };

describe("a pledge refusal naming its error in another spelling", () => {
  it("still matches a lowercase name and a shortMessage-only report", () => {
    expect(contractError(new Error("execution reverted: pledgetoolow"), pledgeTooLow)).toBe(true);
    expect(contractError({ shortMessage: "Execution reverted: PledgeTooLow" }, pledgeTooLow)).toBe(true);
    expect(contractError({ reason: "PledgeTooLow" }, pledgeTooLow)).toBe(true);
    expect(contractError({ cause: { message: "0X12345678" } }, pledgeTooLow)).toBe(true);
  });
  it("still matches nothing for an unrelated failure", () => {
    expect(contractError(new Error("user rejected the request"), pledgeTooLow)).toBe(false);
    expect(contractError(undefined, pledgeTooLow)).toBe(false);
  });
});
