// spec/settlement/contributorAllocation.md, "A timely first wallet confirmation survives replacement"
import { describe, expect, it } from "vitest";
import { walletRegisteredInTime } from "../src/kernels/disposition.ts";
const closesAtMs = Date.parse("2026-12-01T00:00:00Z");
const wallet = { chain: "base", authorized: true, firstAuthorizedAtMs: closesAtMs - 1 };
describe("wallet registration recording spelling", () => {
  it("counts a padded chain the same as an ordinary one", () => {
    expect(walletRegisteredInTime([wallet], " Base ", closesAtMs)).toBe(true);
    expect(walletRegisteredInTime([{ ...wallet, chain: "BASE" }], "base", closesAtMs)).toBe(true);
    expect(walletRegisteredInTime([{ ...wallet, chain: " Solana " }], "base", closesAtMs)).toBe(false);
  });
  it("still counts an ordinary chain as before", () => {
    expect(walletRegisteredInTime([wallet], "base", closesAtMs)).toBe(true);
    expect(walletRegisteredInTime([{ ...wallet, chain: "solana" }], "base", closesAtMs)).toBe(false);
    expect(walletRegisteredInTime([{ ...wallet, authorized: false }], "base", closesAtMs)).toBe(false);
    expect(walletRegisteredInTime([{ ...wallet, firstAuthorizedAtMs: closesAtMs }], "base", closesAtMs)).toBe(false);
    expect(walletRegisteredInTime([], "base", closesAtMs)).toBe(false);
  });
});
