// spec/ui/status.md, "A presentation is a tone, an icon and a word"
import { describe, expect, it } from "vitest";
import { transactionFactOf } from "../src/components/TransactionStatus.tsx";
describe("transaction hash", () => {
  it("a blank transaction hash offers no copy", () => {
    expect(transactionFactOf("")).toBeUndefined();
    expect(transactionFactOf("  ")).toBeUndefined();
    expect(transactionFactOf(undefined)).toBeUndefined();
  });
  it("a named hash stands as given", () => {
    expect(transactionFactOf("0xabc")).toBe("0xabc");
  });
});
