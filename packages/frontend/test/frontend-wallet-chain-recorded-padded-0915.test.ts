// spec/settlement/contributorAllocation.md, "A timely first wallet confirmation survives replacement"
import { describe, expect, it } from "vitest";
import { walletRegisteredInTime } from "../src/kernels/disposition.ts";
const closesAtMs = Date.parse("2026-12-01T00:00:00Z");
const timely = { authorized: true, firstAuthorizedAtMs: closesAtMs - 1 };
describe("wallet chain recording spelling", () => {
  it("names a padded wallet chain the same as an ordinary one", () => {
    expect(walletRegisteredInTime([{ chain: " Base_Sepolia ", ...timely }], "base-sepolia", closesAtMs)).toBe(true);
    expect(walletRegisteredInTime([{ chain: "BASE SEPOLIA", ...timely }], " Base-Sepolia ", closesAtMs)).toBe(true);
  });
  it("still names an ordinary wallet chain as before", () => {
    expect(walletRegisteredInTime([{ chain: "base-sepolia", ...timely }], "base-sepolia", closesAtMs)).toBe(true);
    expect(walletRegisteredInTime([{ chain: "solana-devnet", ...timely }], "base-sepolia", closesAtMs)).toBe(false);
    expect(walletRegisteredInTime([{ chain: " Base_Sepolia ", authorized: true, firstAuthorizedAtMs: closesAtMs }], "base-sepolia", closesAtMs)).toBe(false);
    expect(walletRegisteredInTime([], "base-sepolia", closesAtMs)).toBe(false);
  });
});
