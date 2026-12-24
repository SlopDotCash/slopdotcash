import { describe, expect, it } from "vitest";
import { slotOfText } from "../src/wallets/owner/flowSlots.ts";

const saved = (network: string, payoutPolicy: string) => JSON.stringify({
  version: 1,
  hash: null,
  input: { network, claimId: "claim-1", automatic: true, expectedRevision: 1, payoutPolicy },
  review: { owner: "owner", asset: "asset", capDisplay: "100" },
});

describe("a saved vault creation recorded with underscores", () => {
  it("still recovers its attempt", () => {
    const found = slotOfText(saved("base_mainnet", "security_bounty"));
    expect(found.kind).toBe("owned");
    expect(found).toEqual(slotOfText(saved("base-mainnet", "security-bounty")));
    expect(slotOfText(saved("Base Mainnet", "Security Bounty"))).toEqual(found);
  });
  it("still refuses another policy or network", () => {
    expect(slotOfText(saved("base_mainnet", "bounty_only")).kind).toBe("unreadable");
    expect(slotOfText(saved("nowhere_mainnet", "security_bounty")).kind).toBe("unreadable");
  });
});
