// spec/frontend/fundPool.md, "A balance known to be old asks for nothing"
import { afterEach, describe, expect, it, vi } from "vitest";
import { depositFinal, finalDepositOf } from "../src/screens/funding/pool/settledDeposit.ts";

function stubSession() {
  const entries = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => entries.set(key, value),
    removeItem: (key: string) => entries.delete(key),
  });
}

describe("a settled pool deposit is found under either spelling of its vault", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("a deposit settled for a 0X vault is read back for the 0x spelling, and the reverse", () => {
    stubSession();
    const upper = { network: "base-mainnet", vault: "0X4F8900000000000000000000000000000000ABCD" };
    const lower = { network: "base-mainnet", vault: "0x4f8900000000000000000000000000000000abcd" };
    depositFinal(upper, 5n, 7n);
    expect(finalDepositOf(lower)).toMatchObject({ sentFree: 5n, liveFree: 7n });
    depositFinal(lower, 9n, 11n);
    expect(finalDepositOf(upper)).toMatchObject({ sentFree: 9n, liveFree: 11n });
  });

  it("a Solana vault differing only by case is a different settled deposit", () => {
    stubSession();
    const vault = { network: "solana-mainnet", vault: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" };
    depositFinal(vault, 5n, 7n);
    expect(finalDepositOf({ ...vault, vault: "epjfWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" })).toBeUndefined();
  });
});
