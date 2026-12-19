// spec/fees/buyback.md, "An EVM order first approves exactly its amount to the pinned bridge"
import { describe, expect, it } from "vitest";
import { type BudgetInstruction, computeBudgetWithin } from "../src/dln/solanaArgs.ts";

const computeBudget = "ComputeBudget111111111111111111111111111111";

function limitInstruction(units: number): BudgetInstruction {
  const data = new Uint8Array(5);
  data[0] = 2;
  new DataView(data.buffer).setUint32(1, units, true);
  return { program: computeBudget, accounts: [], data };
}

function priceInstruction(microLamports: bigint): BudgetInstruction {
  const data = new Uint8Array(9);
  data[0] = 3;
  new DataView(data.buffer).setBigUint64(1, microLamports, true);
  return { program: computeBudget, accounts: [], data };
}

describe("computeBudgetWithin default compute unit limit", () => {
  it("prices a price-only order at Solana's default allocation, not a flat 200,000 units", () => {
    // No SetComputeUnitLimit: the default allocation is 200,000 units for
    // the DLN call plus 3,000 for the ComputeBudget instruction itself, so
    // 4,950,000 micro-lamports per unit bids 1,004,850 lamports, above the
    // 1,000,000 lamport cap. A flat 200,000 default would bid 990,000 and
    // wrongly pass.
    expect(computeBudgetWithin([priceInstruction(4_950_000n)], computeBudget).kind).toBe("Refused");
    expect(computeBudgetWithin([priceInstruction(5_000_000n)], computeBudget).kind).toBe("Refused");
  });

  it("keeps price-only orders whose default-allocation bid stays within the cap", () => {
    expect(computeBudgetWithin([priceInstruction(4_000_000n)], computeBudget).kind).toBe("Within");
    expect(computeBudgetWithin([], computeBudget).kind).toBe("Within");
  });

  it("still prices an explicit limit exactly as written", () => {
    expect(computeBudgetWithin([limitInstruction(200_000), priceInstruction(4_950_000n)], computeBudget).kind).toBe("Within");
    expect(computeBudgetWithin([limitInstruction(300_000), priceInstruction(4_000_000n)], computeBudget).kind).toBe("Refused");
  });
});
