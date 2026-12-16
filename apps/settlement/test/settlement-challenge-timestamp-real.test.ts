// spec/contracts/solanaEscrow.md, "The identity authority and the destination both sign a binding for the project's network"
import { describe, expect, it } from "vitest";
import { bindWallet } from "../src/chain/solana/instructions.ts";
const key = "11111111111111111111111111111111" as never;
const terms = (challengeExpiresAt: string) => ({
  program: key, project: key, payer: key, identityAuthority: key,
  destination: "So11111111111111111111111111111111111111112" as never,
  actor: 1n as never, network: `0x${"11".repeat(32)}` as never, expectedVersion: 1n as never,
  claimDigest: `0x${"22".repeat(32)}` as never, expiresAt: 1n as never,
  authorization: { claimId: "123e4567-e89b-12d3-a456-426614174000", nonce: "123e4567-e89b-12d3-a456-426614174001", challengeExpiresAt, message: new Uint8Array(), signature: new Uint8Array() },
});
describe("challenge timestamp real", () => {
  it("a timestamp naming no real moment refuses", () => {
    expect(bindWallet(terms("2026-02-30T00:00:00.000Z")).kind).toBe("refused");
    expect(bindWallet(terms("2026-13-01T00:00:00.000Z")).kind).toBe("refused");
  });
  it("a real timestamp still binds", () => {
    expect(bindWallet(terms("2026-02-28T00:00:00.000Z")).kind).toBe("built");
  });
});
