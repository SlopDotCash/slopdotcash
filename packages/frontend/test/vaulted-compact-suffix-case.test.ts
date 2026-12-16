// spec/frontend/poolListing.md, "Home opens on the Funded projects, and its All projects view adds each project left out only for its funding, labelled unfunded with no amount"
import { describe, expect, it } from "vitest";
import { funded, pool } from "../src/screens/home/fixtures.ts";
import { cardReward, type ListedProject } from "../src/screens/home/listing.ts";

const vaulted = (amountMinor: bigint, monthlyCapDisplay: string): ListedProject => ({
  ...pool,
  funding: funded(amountMinor),
  reward: { ...pool.reward, monthlyCapMinor: amountMinor, monthlyCapDisplay },
});

describe("vaulted compact amount suffixes", () => {
  it("lowercases every compact suffix, not only K", () => {
    expect(cardReward(vaulted(5_000_000_000n, "5,000 USDC")).amount).toBe("$5k");
    expect(cardReward(vaulted(1_000_000_000_000n, "1,000,000 USDC")).amount).toBe("$1m");
    expect(cardReward(vaulted(2_500_000_000_000_000n, "2,500,000,000 USDC")).amount).toBe("$2.5b");
  });
});
