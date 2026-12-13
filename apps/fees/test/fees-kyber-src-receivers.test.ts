// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { swapMatches } from "../src/kyber/route.vibe";
import type { SwapDescription } from "../src/kyber/swap.ts";

const citation =
  'spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"';

const request = {
  token: "0x1111111111111111111111111111111111111111",
  wallet: "0x3333333333333333333333333333333333333333",
  amountIn: 1_000n,
  minReturn: 900n, target: "0x2222222222222222222222222222222222222222",
};

function description(overrides: Partial<SwapDescription>): SwapDescription {
  return {
    srcToken: request.token,
    dstToken: "0x2222222222222222222222222222222222222222",
    srcReceivers: 0,
    srcAmounts: 0,
    feeReceivers: 0,
    feeAmounts: 0,
    dstReceiver: request.wallet,
    amount: request.amountIn,
    minReturnAmount: request.minReturn,
    entry: "swap",
    ...overrides,
  };
}

describe("kyber swapMatches src receivers", () => {
  it(`refuses a swap that skims to a src receiver (${citation})`, () => {
    expect(swapMatches(description({ srcReceivers: 1, srcAmounts: 1 }), request as never)).toBe(false);
  });

  it(`refuses a swap with src amounts but no src receivers (${citation})`, () => {
    expect(swapMatches(description({ srcAmounts: 1 }), request as never)).toBe(false);
  });

  it(`still matches a swap with no src or fee receivers (${citation})`, () => {
    expect(swapMatches(description({}), request as never)).toBe(true);
  });
});
