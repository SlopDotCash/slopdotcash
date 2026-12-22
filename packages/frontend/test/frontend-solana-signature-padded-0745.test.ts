// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { isSolanaSignature } from "../src/wallets/fee/feeCalls.ts";

const signature = "1".repeat(64);

describe("Solana signature recording spelling", () => {
  it("recognises a padded signature the same as an ordinary one", () => {
    expect(isSolanaSignature(` ${signature} `)).toBe(true);
    expect(isSolanaSignature(signature)).toBe(true);
  });

  it("still reads a non-signature as no signature", () => {
    expect(isSolanaSignature(" not-a-signature ")).toBe(false);
    expect(isSolanaSignature("   ")).toBe(false);
  });
});
