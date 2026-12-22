// spec/settlement/contributorAllocation.md, "A timely first wallet confirmation survives replacement"
import { describe, expect, it } from "vitest";
import { walletRegisteredInTime } from "../src/kernels/disposition.ts";

describe("wallet chain recording spelling", () => {
  it("registers a padded chain the same as an ordinary one", () => {
    const closesAtMs = 10_000;
    expect(walletRegisteredInTime([{ chain: " Base ", authorized: true, firstAuthorizedAtMs: 5_000 }], "base", closesAtMs)).toBe(true);
    expect(walletRegisteredInTime([{ chain: "base", authorized: true, firstAuthorizedAtMs: 5_000 }], " Base ", closesAtMs)).toBe(true);
    expect(walletRegisteredInTime([{ chain: " Base ", authorized: false, firstAuthorizedAtMs: 5_000 }], "base", closesAtMs)).toBe(false);
    expect(walletRegisteredInTime([{ chain: " Base ", authorized: true, firstAuthorizedAtMs: 10_000 }], "base", closesAtMs)).toBe(false);
    expect(walletRegisteredInTime([{ chain: " Solana ", authorized: true, firstAuthorizedAtMs: 5_000 }], "base", closesAtMs)).toBe(false);
  });
});
