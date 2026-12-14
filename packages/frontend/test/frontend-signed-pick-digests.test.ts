// spec/settlement/prizePots.md, "Picks resume from the sponsor's staging account"
import { type Address, base58Encode } from "@repo/platform/chain/solanaWire";
import type { PrizePot, PrizeSolanaAttestation } from "@repo/settlement/client";
import { pickSourceDigestSolana } from "@repo/settlement/chain/solana/prize/tree";
import { describe, expect, it } from "vitest";
import { signedPickDigests } from "../src/wallets/prize/solanaPrizePlan.ts";

const vault = base58Encode(new Uint8Array(32).fill(7)) as Address;
const pot: PrizePot = {
  id: "pz_sol", title: "Fix the parser", description: "Prize for parser work.", sponsor: { login: "octo", githubId: "1" },
  repositories: [], network: "solana-mainnet", token: vault, rule: "picks", statedAmount: "1000000", windowStart: 1, windowEnd: 2,
  payoutDeadline: 3, prizeId: `0x${"5".repeat(64)}`, status: "registered", vault,
};
const entry = { actorId: "100", gross: "1000000", sourceDigest: pickSourceDigestSolana(vault, 1, 100n) };
const list: PrizeSolanaAttestation = {
  kind: "picks", sequence: 1, entries: [entry], total: "1000000", count: 1,
  root: `0x${"ab".repeat(32)}`, attestation: "cd".repeat(64), signer: vault,
};

describe("signed pick digests", () => {
  it("does not pass an empty or miscounted picks list", () => {
    expect(signedPickDigests(pot, list)).toBe(true);
    expect(signedPickDigests(pot, { ...list, entries: [], count: 0, total: "0" })).toBe(false);
    expect(signedPickDigests(pot, { ...list, count: 2 })).toBe(false);
    expect(signedPickDigests(pot, { ...list, total: "2000000" })).toBe(false);
  });
});
