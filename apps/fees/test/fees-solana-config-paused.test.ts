// spec/fees/submissionFeeDeposits.md, "A deposit pays its pull request only when it meets every term, and only one deposit pays it"
import { describe, expect, it } from "vitest";
import { CONFIG_DISCRIMINATOR, decodeSubmissionConfig } from "../src/submissionFee/solanaProgram.ts";

const citation = 'spec/fees/submissionFeeDeposits.md, "A deposit pays its pull request only when it meets every term, and only one deposit pays it"';

function configBytes(paused: number, length = 122): Uint8Array {
  const bytes = new Uint8Array(length);
  bytes.set(CONFIG_DISCRIMINATOR, 0);
  if (length > 120) bytes[120] = paused;
  if (length > 121) bytes[121] = 254;
  return bytes;
}

describe("Solana submission-fee Config decoding", () => {
  it(`reads the deposits-paused bool only from its exact 122-byte layout (${citation})`, () => {
    expect(decodeSubmissionConfig(configBytes(0))?.depositsPaused).toBe(false);
    expect(decodeSubmissionConfig(configBytes(1))?.depositsPaused).toBe(true);
    expect(decodeSubmissionConfig(configBytes(2))).toBeUndefined();
    expect(decodeSubmissionConfig(configBytes(255))).toBeUndefined();
    expect(decodeSubmissionConfig(configBytes(1, 121))).toBeUndefined();
    expect(decodeSubmissionConfig(configBytes(1, 123))).toBeUndefined();
  });
});
