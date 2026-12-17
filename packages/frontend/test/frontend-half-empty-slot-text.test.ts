import { describe, expect, it } from "vitest";
import { slotOfText, textOfSlot } from "../src/wallets/owner/flowSlots.ts";
describe("half empty slot text", () => {
  it("a slot with no attempt identity writes no unreadable text", () => {
    expect(textOfSlot({ account: 0, plan: "p", attempt: { identity: "", bytesId: "request", hash: "", candidate: "" } })).toBeNull();
    expect(textOfSlot({ account: 0, plan: "p", attempt: { identity: "attempt", bytesId: "", hash: "", candidate: "" } })).toBeNull();
    const text = textOfSlot({ account: 0, plan: "p", attempt: { identity: "attempt", bytesId: "request", hash: "", candidate: "" } });
    expect(slotOfText(text).kind).toBe("owned");
  });
});
