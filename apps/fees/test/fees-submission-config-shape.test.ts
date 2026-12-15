// spec/fees/submissionFeeDeposits.md, "A deposit pays its pull request only when it meets every term, and only one deposit pays it"
import { describe, expect, it } from "vitest";
import { CONFIG_DISCRIMINATOR, decodeSubmissionConfig } from "../src/submissionFee/solanaProgram.ts";

const configBytes = (paused: number): Uint8Array => {
  const bytes = new Uint8Array(122);
  bytes.set(CONFIG_DISCRIMINATOR, 0);
  bytes[120] = paused;
  return bytes;
};

describe("submission config paused flag", () => {
  it("refuses a config whose paused byte is neither 0 nor 1", () => {
    expect(decodeSubmissionConfig(configBytes(2))).toBeUndefined();
  });
  it("still reads a paused and an unpaused config", () => {
    expect(decodeSubmissionConfig(configBytes(1))?.depositsPaused).toBe(true);
    expect(decodeSubmissionConfig(configBytes(0))?.depositsPaused).toBe(false);
  });
});
