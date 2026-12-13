// spec/fees/runtime.md, "The preflight refuses an incomplete live configuration"; spec/fees/feeReport.md, "Only an administrator reads the fee report, and it never contains a signed transaction or secret"
import { describe, expect, it } from "vitest";
import { publicAddress } from "../src/programs/feeTail.ts";
import { isTokenAddress } from "../src/runtime/networks.vibe";
import { solanaSeedKey } from "../src/signer/solanaKey.ts";

const runtimeCitation = 'spec/fees/runtime.md, "The preflight refuses an incomplete live configuration"';
const reportCitation = 'spec/fees/feeReport.md, "Only an administrator reads the fee report, and it never contains a signed transaction or secret"';

describe("fees Solana address validation requires exact 32-byte public keys", () => {
  it(`rejects non-32-byte base58 strings in isTokenAddress (${runtimeCitation})`, () => {
    for (const badAddress of ["1".repeat(33), "z".repeat(44), `1${"z".repeat(43)}`, `S1${"z".repeat(30)}`]) {
      expect(isTokenAddress("Solana", badAddress)).toBe(false);
    }
    for (const validAddress of [
      "9EyxVhhnCJH4QL5bDsRyukrkHFyitFMuf45UDdLxm4BY",
      "So11111111111111111111111111111111111111112",
      "1".repeat(32),
      "z".repeat(43),
    ]) {
      expect(isTokenAddress("Solana", validAddress)).toBe(true);
    }
    expect(isTokenAddress("Base", `0x${"a".repeat(40)}`)).toBe(true);
    expect(isTokenAddress("Base", `0x${"A".repeat(40)}`)).toBe(false);
  });

  it(`rejects non-32-byte base58 strings in feeTail publicAddress redaction (${reportCitation})`, () => {
    for (const badAddress of ["1".repeat(33), "z".repeat(44), `1${"z".repeat(43)}`, `S1${"z".repeat(30)}`]) {
      expect(publicAddress("solana", badAddress)).toBe(false);
    }
    for (const validAddress of [
      "9EyxVhhnCJH4QL5bDsRyukrkHFyitFMuf45UDdLxm4BY",
      "So11111111111111111111111111111111111111112",
      "1".repeat(32),
      "z".repeat(43),
    ]) {
      expect(publicAddress("solana", validAddress)).toBe(true);
    }
    expect(publicAddress("base", `0x${"aB".repeat(20)}`)).toBe(true);
    expect(publicAddress(undefined, "9EyxVhhnCJH4QL5bDsRyukrkHFyitFMuf45UDdLxm4BY")).toBe(false);
  });
});

describe("solanaSeedKey", () => {
  it("keeps the address and signature of the seed it was made from when the caller reuses the buffer", () => {
    const seed = Uint8Array.from({ length: 32 }, (_, index) => index + 1);
    const key = solanaSeedKey(seed);
    expect(key).toBeDefined();
    const message = new TextEncoder().encode("slop");
    const before = key?.sign(message);
    seed.fill(9);
    expect(key?.sign(message)).toEqual(before);
    expect(key?.publicHalf).toBe(key?.address);
  });
});
