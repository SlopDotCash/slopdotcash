// spec/settlement/vaultSnapshots.md, "A failed refresh keeps the last totals marked stale"
import { describe, expect, it } from "vitest";
import { vaultMinorOf } from "../src/screens/funding/vault/VaultTotals.tsx";

describe("vault minor amounts", () => {
  it("reads a canonical amount and refuses an unreadable one without throwing", () => {
    expect(vaultMinorOf("1500000")).toBe(1500000n);
    expect(vaultMinorOf("0")).toBe(0n);
    expect(vaultMinorOf(null)).toBeNull();
    expect(vaultMinorOf("")).toBeNull();
    expect(vaultMinorOf("not-a-number")).toBeNull();
    expect(vaultMinorOf("-5")).toBeNull();
    expect(vaultMinorOf("1.5")).toBeNull();
  });
});
