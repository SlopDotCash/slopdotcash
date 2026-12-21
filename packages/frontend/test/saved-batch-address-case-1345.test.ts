import { describe, expect, it } from "vitest";
import { sameBatch } from "../src/screens/funding/vault/savedPlans.ts";

describe("sameBatch", () => {
  it("matches the same batch written in a different hex case", () => {
    const saved = { from: `0x${"Ab".repeat(20)}`, chainId: "0x2105", calls: [{ to: `0x${"Cd".repeat(20)}`, data: "0xABCD", value: "0X0" }] };
    const expected = { from: `0x${"ab".repeat(20)}`, chainId: "0x2105", calls: [{ to: `0x${"cd".repeat(20)}`, data: "0xabcd", value: "0x0" }] };
    expect(sameBatch(saved as never, expected as never)).toBe(true);
  });
  it("still refuses a different call or chain", () => {
    const saved = { from: `0x${"ab".repeat(20)}`, chainId: "0x2105", calls: [{ to: `0x${"cd".repeat(20)}`, data: "0xabcd", value: "0x0" }] };
    const otherCall = { ...saved, calls: [{ ...saved.calls[0], data: "0x1234" }] };
    const otherChain = { ...saved, chainId: "0x1" };
    expect(sameBatch(saved as never, otherCall as never)).toBe(false);
    expect(sameBatch(saved as never, otherChain as never)).toBe(false);
  });
});
