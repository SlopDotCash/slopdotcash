// spec/frontend/walletAttempt.md, "A late wallet reply changes only the slot that still holds its own attempt"
import { describe, expect, it } from "vitest";
import { textOfSlot } from "../src/wallets/owner/flowSlots.ts";
import { slotKeeper } from "../src/wallets/owner/slotKeeper.vibe";

function storageOf() {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
}

const owned = textOfSlot({
  account: 1,
  attempt: { identity: "attempt-1", bytesId: "transfer", hash: "", candidate: "" },
  plan: "plan-a",
});

describe("slotKeeper plan", () => {
  it("forgets the plan when the stored slot is gone or cleared as unreadable", () => {
    const storage = storageOf();
    const keeper = slotKeeper(storage, { transfer: "key" });
    storage.setItem("key", owned ?? "");
    expect(keeper.read("transfer").kind).toBe("owned");
    expect(keeper.plan("transfer")).toBe("plan-a");

    storage.removeItem("key");
    expect(keeper.read("transfer").kind).toBe("empty");
    expect(keeper.plan("transfer")).toBe("");

    storage.setItem("key", owned ?? "");
    expect(keeper.read("transfer").kind).toBe("owned");
    expect(keeper.plan("transfer")).toBe("plan-a");
    storage.setItem("key", "not a slot");
    expect(keeper.read("transfer").kind).toBe("unreadable");
    expect(keeper.plan("transfer")).toBe("");
    expect(keeper.clearUnreadable("transfer")).toBe(true);
    expect(keeper.plan("transfer")).toBe("");
  });
});
