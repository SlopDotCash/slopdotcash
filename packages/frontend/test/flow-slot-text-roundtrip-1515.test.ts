// spec/frontend/walletAttempt.md, "A late wallet reply changes only the slot that still holds its own attempt"
import { describe, expect, it } from "vitest";
import { type OwnedSlot, slotOfText, textOfSlot } from "../src/wallets/owner/flowSlots.ts";

const slot = (overrides: Partial<OwnedSlot>): OwnedSlot => ({
  account: 7,
  plan: "{}",
  attempt: { identity: "attempt-1", bytesId: "request-1", hash: "", candidate: "" },
  ...overrides,
});

describe("textOfSlot round-trips through slotOfText", () => {
  it("writes nothing for a slot whose identity is set but whose request is empty, instead of text that reads back unreadable", () => {
    const half = slot({ attempt: { identity: "attempt-1", bytesId: "", hash: "", candidate: "" } });
    expect(textOfSlot(half)).toBeNull();
    const noIdentity = slot({ attempt: { identity: "", bytesId: "request-1", hash: "", candidate: "" } });
    expect(textOfSlot(noIdentity)).toBeNull();
  });

  it("still writes a complete slot that reads back as the same slot", () => {
    const complete = slot({});
    const text = textOfSlot(complete);
    expect(text).not.toBeNull();
    expect(slotOfText(text)).toEqual({ kind: "owned", slot: complete });
  });
});
