import { describe, expect, it } from "vitest";
import { slotWritable, type SlotStorage } from "../src/wallets/core/slots.ts";

function storageOf(entries: Record<string, string>): { storage: SlotStorage; entries: Record<string, string> } {
  return {
    entries,
    storage: {
      getItem: (key) => entries[key] ?? null,
      setItem: (key, value) => {
        entries[key] = value;
      },
      removeItem: (key) => {
        delete entries[key];
      },
    },
  };
}

describe("slotWritable", () => {
  it("the writability probe restores whatever it found instead of deleting it", () => {
    const kept = storageOf({ "slop:wallet-attempt:probe": "kept", other: "1" });
    expect(slotWritable(kept.storage)).toBe(true);
    expect(kept.entries).toEqual({ "slop:wallet-attempt:probe": "kept", other: "1" });

    const empty = storageOf({ other: "1" });
    expect(slotWritable(empty.storage)).toBe(true);
    expect(empty.entries).toEqual({ other: "1" });

    expect(slotWritable(undefined)).toBe(false);
  });
});
