// spec/fees/submissionFeeDeposits.md, "A deposit pays its pull request only when it meets every term, and only one deposit pays it"
import { describe, expect, it } from "vitest";
import { CONFIG_DISCRIMINATOR, decodeSubmissionConfig } from "../src/submissionFee/solanaProgram.ts";

const citation = 'spec/fees/submissionFeeDeposits.md, "A deposit pays its pull request only when it meets every term, and only one deposit pays it"';

function configBytes(paused: number, length = 122): Uint8Array {
  const bytes = new Uint8Array(length);
  bytes.set(CONFIG_DISCRIMINATOR, 0);
  if (length > 120) bytes[120] = paused;
  return bytes;
}

describe("Solana submission config decoding", () => {
  it(`reads an exact config account, paused or not (${citation})`, () => {
    expect(decodeSubmissionConfig(configBytes(0))?.depositsPaused).toBe(false);
    expect(decodeSubmissionConfig(configBytes(1))?.depositsPaused).toBe(true);
  });

  it(`refuses a config whose paused flag is not a boolean byte (${citation})`, () => {
    expect(decodeSubmissionConfig(configBytes(2))).toBeUndefined();
    expect(decodeSubmissionConfig(configBytes(255))).toBeUndefined();
  });

  it(`refuses a config with bytes past the account layout (${citation})`, () => {
    expect(decodeSubmissionConfig(configBytes(0, 123))).toBeUndefined();
    expect(decodeSubmissionConfig(configBytes(1, 169))).toBeUndefined();
  });
});
