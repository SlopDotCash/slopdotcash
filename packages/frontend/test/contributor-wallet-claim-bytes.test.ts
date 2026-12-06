// spec/frontend/requests.md, "Only the current request may publish its validated result"
import { describe, expect, it } from "vitest";
import { claimValid } from "../src/screens/points/reads.vibe";

const citation = 'spec/frontend/requests.md, "Only the current request may publish its validated result"';

function sampleClaim(address: string) {
  return {
    schemaVersion: 1,
    claimId: "claim-1",
    githubActorId: "42",
    githubLogin: "alice",
    address,
    chain: "solana",
    source: "issue",
    issueRepository: "SlopDotCash/slopdotcash",
    issueNumber: 1,
    sourceBodySha256: "a".repeat(64),
    observedAt: "2026-12-06T00:00:00.000Z",
    recordDigest: "b".repeat(64),
    supersedesClaimId: null,
  };
}

describe("Contributor points wallet claim Solana address validation", () => {
  it(`rejects non-32-byte base58 wallet claim addresses (${citation})`, () => {
    for (const badAddress of ["2".repeat(32), "1".repeat(33), "z".repeat(44), `1${"z".repeat(43)}`]) {
      expect(claimValid(sampleClaim(badAddress), "42")).toBe(false);
    }
  });

  it(`accepts exact 32-byte Solana wallet claim addresses (${citation})`, () => {
    for (const validAddress of ["1".repeat(32), "z".repeat(43), "7EcDhSYGxXyscszYEp35KHN8vvw3svAuLKTzXwCFLtV"]) {
      expect(claimValid(sampleClaim(validAddress), "42")).toBe(true);
    }
  });
});
