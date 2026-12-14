// spec/settlement/prizePots.md, "A pot pays in the network's stablecoin or a reviewed project token"
import { describe, expect, it } from "vitest";
import { prizeTokenOf } from "../src/kernels/prizeTokens.ts";

const baseUsdc = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const solanaUsdc = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

describe("prizeTokenOf address spelling", () => {
  it("reads an EVM prize token named without its 0x prefix", () => {
    expect(prizeTokenOf("base-mainnet", baseUsdc)?.symbol).toBe("USDC");
    expect(prizeTokenOf("base-mainnet", baseUsdc.slice(2))?.symbol).toBe("USDC");
    expect(prizeTokenOf("base-mainnet", baseUsdc.slice(2).toUpperCase())?.symbol).toBe("USDC");
    expect(prizeTokenOf("base-mainnet", `0X${baseUsdc.slice(2)}`)?.symbol).toBe("USDC");
  });

  it("keeps a Solana prize mint case-exact and refuses a padded EVM address", () => {
    expect(prizeTokenOf("solana-mainnet", solanaUsdc)?.symbol).toBe("USDC");
    expect(prizeTokenOf("solana-mainnet", solanaUsdc.toLowerCase())).toBeUndefined();
    expect(prizeTokenOf("base-mainnet", ` ${baseUsdc} `)).toBeUndefined();
    expect(prizeTokenOf("base-mainnet", baseUsdc.slice(2, -1))).toBeUndefined();
  });
});
