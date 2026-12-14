import { describe, expect, it } from "vitest";
import { assetOf, networkOf } from "../src/projects/store/codec.vibe";

const manifest = (chain: string) => ({ reward: { chain } }) as never;

describe("projects codec network lookup", () => {
  it("reads known chains and refuses prototype or unknown chains without throwing", () => {
    expect(networkOf(manifest("base"))).toBe(1);
    expect(networkOf(manifest("solana"))).toBe(4);
    expect(networkOf(manifest("constructor"))).toBe(0);
    expect(networkOf(manifest("toString"))).toBe(0);
    expect(networkOf(manifest("mars"))).toBe(0);
    expect(assetOf(manifest("base")).decimals).toBe(6);
    expect(assetOf(manifest("constructor"))).toEqual({ identity: "constructor:", decimals: 0 });
    expect(assetOf(manifest("mars"))).toEqual({ identity: "mars:", decimals: 0 });
  });
});
