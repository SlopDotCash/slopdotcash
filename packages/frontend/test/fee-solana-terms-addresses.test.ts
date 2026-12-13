// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import {
  publishedSolanaTerms,
  publishedSolanaWay,
  publishedTerms,
  tokenOf,
  wayKey,
  type FeeTerms,
} from "../src/wallets/fee/feeCalls.ts";

const stableMinor = "2000000";
const termsWith = (solana: Partial<typeof publishedSolanaTerms>): FeeTerms => ({
  ...publishedTerms,
  solana: { ...publishedSolanaTerms, ...solana },
});

describe("published Solana fee terms accept only exact-length addresses", () => {
  it("offers the Solana way for the published terms (spec/frontend/feePages.md, \"A pay page offers a way to pay only from a record that equals the published terms\")", () => {
    expect(publishedSolanaWay(publishedTerms, stableMinor)).not.toBeNull();
  });

  it("rejects a program id that decodes to 33 bytes (spec/frontend/feePages.md, \"A pay page offers a way to pay only from a record that equals the published terms\")", () => {
    expect(publishedSolanaWay(termsWith({ programId: "1".repeat(33) }), stableMinor)).toBeNull();
  });

  it("rejects a token that decodes to more than 32 bytes (spec/frontend/feePages.md, \"A pay page offers a way to pay only from a record that equals the published terms\")", () => {
    expect(publishedSolanaWay(termsWith({ token: "z".repeat(44) }), stableMinor)).toBeNull();
  });

  it("rejects a kept-to address that decodes to 33 bytes (spec/frontend/feePages.md, \"A pay page offers a way to pay only from a record that equals the published terms\")", () => {
    expect(publishedSolanaWay(termsWith({ keptTo: "1".repeat(33) }), stableMinor)).toBeNull();
  });

  it("still offers the way for a 32-zero-byte program id, which is a valid address (spec/frontend/feePages.md, \"A pay page offers a way to pay only from a record that equals the published terms\")", () => {
    expect(publishedSolanaWay(termsWith({ programId: "1".repeat(32) }), stableMinor)).not.toBeNull();
  });
});

describe("Solana fee token lookup accepts only exact-length addresses", () => {
  it("resolves the published Solana fee token (spec/frontend/feePages.md, \"A pay page offers a way to pay only from a record that equals the published terms\")", () => {
    expect(tokenOf(publishedTerms, publishedSolanaTerms.network, publishedSolanaTerms.token)).toEqual({
      kind: "stable",
      symbol: publishedSolanaTerms.symbol,
      decimals: publishedSolanaTerms.decimals,
    });
  });

  it("rejects a token that decodes to 33 bytes (spec/frontend/feePages.md, \"A pay page offers a way to pay only from a record that equals the published terms\")", () => {
    const bad = "1".repeat(33);
    expect(tokenOf(termsWith({ token: bad }), publishedSolanaTerms.network, bad)).toBeUndefined();
  });

  it("rejects a 44-character token that decodes to more than 32 bytes (spec/frontend/feePages.md, \"A pay page offers a way to pay only from a record that equals the published terms\")", () => {
    const bad = "z".repeat(44);
    expect(tokenOf(termsWith({ token: bad }), publishedSolanaTerms.network, bad)).toBeUndefined();
  });

  it("rejects a 32-character token that decodes to fewer than 32 bytes (spec/frontend/feePages.md, \"A pay page offers a way to pay only from a record that equals the published terms\")", () => {
    const bad = "2".repeat(32);
    expect(tokenOf(termsWith({ token: bad }), publishedSolanaTerms.network, bad)).toBeUndefined();
  });

  it("accepts a 32-zero-byte token, which is a valid 32-byte address (spec/frontend/feePages.md, \"A pay page offers a way to pay only from a record that equals the published terms\")", () => {
    const zeroAddress = "1".repeat(32);
    expect(tokenOf(termsWith({ token: zeroAddress }), publishedSolanaTerms.network, zeroAddress)).toEqual({
      kind: "stable",
      symbol: publishedSolanaTerms.symbol,
      decimals: publishedSolanaTerms.decimals,
    });
  });
});

describe("a pay way key keeps a Solana token's case", () => {
  it("does not fold a Solana mint to lowercase (spec/frontend/feePages.md, \"A pay page offers a way to pay only from a record that equals the published terms\")", () => {
    expect(wayKey({ network: "solana-mainnet", token: "AbCdEfGh" })).toBe("solana-mainnet:AbCdEfGh");
  });

  it("keys two Solana mints that differ only by case as different ways (spec/frontend/feePages.md, \"A pay page offers a way to pay only from a record that equals the published terms\")", () => {
    expect(wayKey({ network: "solana-mainnet", token: "AbCdEfGh" })).not.toBe(wayKey({ network: "solana-mainnet", token: "aBcDeFgH" }));
  });

  it("still folds an EVM token to lowercase (spec/frontend/feePages.md, \"A pay page offers a way to pay only from a record that equals the published terms\")", () => {
    expect(wayKey({ network: "base-mainnet", token: "0xAbCdEf0123456789AbCdEf0123456789AbCdEf01" })).toBe("base-mainnet:0xabcdef0123456789abcdef0123456789abcdef01");
  });
});
