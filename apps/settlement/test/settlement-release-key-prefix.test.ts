// spec/settlement/reserveRelease.md, "A reserve retains the admitted root and complete allocation"
import { assert, describe, it } from "@effect/vitest";
import { releaseKey } from "../src/reserveRelease/store.vibe";

describe("releaseKey", () => {
  it('a vault spelled with an uppercase 0X prefix keys the same release state as the 0x spelling (spec/settlement/reserveRelease.md, "A reserve retains the admitted root and complete allocation")', () => {
    const upper = releaseKey({ network: "base-mainnet", vault: "0X4F8900000000000000000000000000000000ABCD", period: "2026-12" });
    const lower = releaseKey({ network: "base-mainnet", vault: "0x4f8900000000000000000000000000000000abcd", period: "2026-12" });
    assert.strictEqual(upper, lower);
    const solana = releaseKey({ network: "solana-mainnet", vault: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", period: "2026-12" });
    const recased = releaseKey({ network: "solana-mainnet", vault: "epjfWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", period: "2026-12" });
    assert.notStrictEqual(solana, recased);
  });
});
