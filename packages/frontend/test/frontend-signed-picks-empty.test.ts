// spec/settlement/prizePots.md, "Slop prepares one unsigned step and the page signs it only when its own rebuild is identical"; spec/settlement/prizePots.md, "Picks resume from the sponsor's staging account"
import { describe, expect, it } from "vitest";
import { pickSourceDigestSolana } from "@repo/settlement/chain/solana/prize/tree";
import { signedPickDigests } from "../src/wallets/prize/solanaPrizePlan.ts";
const vault = "11111111111111111111111111111111";
const pot = { vault } as never;
describe("signed picks empty", () => {
  it("an empty pick list is no signed list", () => {
    expect(signedPickDigests(pot, { sequence: 0, entries: [] } as never)).toBe(false);
  });
  it("a pick naming its digest still reads signed", () => {
    const sourceDigest = pickSourceDigestSolana(vault as never, 0, 1n);
    expect(signedPickDigests(pot, { sequence: 0, entries: [{ actorId: "1", sourceDigest }] } as never)).toBe(true);
    expect(signedPickDigests(pot, { sequence: 0, entries: [{ actorId: "1", sourceDigest: `0x${"00".repeat(32)}` }] } as never)).toBe(false);
  });
});
