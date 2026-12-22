// spec/backend/listing.md, "Funding never decides placement and placement never establishes funding"
import { describe, expect, it } from "vitest";
import { initialAsset } from "../src/screens/admin/editor.ts";

const project = (pad: (value: string) => string) => ({
  manifest: {
    reward: { kind: "monthly-pool", chain: pad("solana") },
    rewardAsset: { network: pad("base"), kind: pad("token"), address: pad("0xasset"), symbol: pad("TOK") },
  },
}) as never;
const padded = (value: string) => ` ${value} `;
const plain = (value: string) => value;

describe("initial asset recording spelling", () => {
  it("opens a padded stored asset the same as an ordinary one", () => {
    expect(initialAsset(project(padded))).toEqual(initialAsset(project(plain)));
    expect(initialAsset(project(plain))).toEqual({ network: "base", kind: "token", address: "0xasset", symbol: "TOK" });
    const capitalised = { manifest: { reward: { kind: "monthly-pool", chain: "solana" }, rewardAsset: { network: " BASE ", kind: " TOKEN ", address: " 0xasset ", symbol: " TOK " } } } as never;
    expect(initialAsset(capitalised)).toEqual(initialAsset(project(plain)));
  });

  it("falls back on a padded reward chain, and past an unknown kind", () => {
    const noStored = (chain: string) => ({ manifest: { reward: { kind: "monthly-pool", chain } } }) as never;
    expect(initialAsset(noStored(" Solana "))).toEqual(initialAsset(noStored("solana")));
    expect(initialAsset(noStored("solana")).network).toBe("solana");
    expect(initialAsset(noStored("solana")).kind).toBe("stablecoin");
    const unknownKind = { manifest: { reward: { kind: "monthly-pool", chain: " base " }, rewardAsset: { network: "base", kind: " Weird ", address: "0xasset", symbol: "TOK" } } } as never;
    expect(initialAsset(unknownKind).network).toBe("base");
    expect(initialAsset(unknownKind).kind).toBe("stablecoin");
  });
});
