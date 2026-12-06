// spec/settlement/ownerTransactions.md, "The pending request is saved before the wallet call and recovered without resubmission"
import { describe, expect, it } from "vitest";
import { planOf } from "../src/wallets/owner/ownerPlans.schema.ts";
import { creationIdValid } from "../src/wallets/owner/vaultSetup.vibe";

const citation = 'spec/settlement/ownerTransactions.md, "The pending request is saved before the wallet call and recovered without resubmission"';

describe("Solana owner transaction plans and vault creation signatures require exact byte lengths", () => {
  it(`rejects Solana funding, commitment, and setting plans whose blockhash decodes to 33 bytes (${citation})`, () => {
    for (const badBlockhash of ["1".repeat(33), "z".repeat(44), `1${"z".repeat(43)}`]) {
      expect(
        planOf(JSON.stringify({ kind: "solanaFunding", operation: "deposit", gross: "1000000", blockhash: badBlockhash })),
      ).toBeUndefined();
      expect(
        planOf(
          JSON.stringify({
            kind: "solanaCommitment",
            sourceDigest: "a".repeat(64),
            githubUserId: "42",
            gross: "1000000",
            blockhash: badBlockhash,
          }),
        ),
      ).toBeUndefined();
      expect(
        planOf(JSON.stringify({ kind: "solanaSetting", cap: "250000000", enabled: true, blockhash: badBlockhash })),
      ).toBeUndefined();
    }
  });

  it(`accepts Solana owner plans whose blockhash decodes to exact 32 bytes (${citation})`, () => {
    for (const validBlockhash of ["1".repeat(32), "z".repeat(43)]) {
      expect(
        planOf(JSON.stringify({ kind: "solanaFunding", operation: "withdraw", gross: "1000000", blockhash: validBlockhash })),
      ).toEqual({ kind: "solanaFunding", operation: "withdraw", gross: "1000000", blockhash: validBlockhash });
      expect(
        planOf(
          JSON.stringify({
            kind: "solanaCommitment",
            sourceDigest: "b".repeat(64),
            githubUserId: "42",
            gross: "1000000",
            blockhash: validBlockhash,
          }),
        ),
      ).toEqual({
        kind: "solanaCommitment",
        sourceDigest: "b".repeat(64),
        githubUserId: "42",
        gross: "1000000",
        blockhash: validBlockhash,
      });
      expect(
        planOf(JSON.stringify({ kind: "solanaSetting", cap: "250000000", enabled: false, blockhash: validBlockhash })),
      ).toEqual({ kind: "solanaSetting", cap: "250000000", enabled: false, blockhash: validBlockhash });
    }
  });

  it(`rejects Solana vault creation transaction ids that do not decode to 64 bytes (${citation})`, () => {
    for (const badSignature of ["z".repeat(86), "z".repeat(88), "1".repeat(88)]) {
      expect(creationIdValid("solana-mainnet", badSignature)).toBe(false);
      expect(creationIdValid("solana-devnet", badSignature)).toBe(false);
    }
  });

  it(`accepts Solana vault creation transaction ids that decode to exact 64 bytes including leading-zero encodings (${citation})`, () => {
    for (const validSignature of ["z".repeat(87), `11${"z".repeat(84)}`, "1".repeat(64)]) {
      expect(creationIdValid("solana-mainnet", validSignature)).toBe(true);
      expect(creationIdValid("solana-devnet", validSignature)).toBe(true);
    }
    expect(creationIdValid("base-mainnet", `0x${"ab".repeat(32)}`)).toBe(true);
    expect(creationIdValid("base-mainnet", "z".repeat(87))).toBe(false);
  });
});
