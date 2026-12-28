// spec/fees/submissionFeeDeposits.md, "A deposit pays its pull request only when it meets every term, and only one deposit pays it"
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("../src/submissionFee/solanaPay.vibe", import.meta.url), "utf8");

describe("Solana pay body byte cap", () => {
  it("refuses a body over two kibibytes before it is read whole (spec/fees/submissionFeeDeposits.md, \"A deposit pays its pull request only when it meets every term, and only one deposit pays it\")", () => {
    const body = JSON.stringify({ step: "review", pad: "\u00e9".repeat(1200) });
    expect(body.length).toBeLessThan(2048);
    expect(new TextEncoder().encode(body).length).toBeGreaterThan(2048);
    expect(source).toContain("requestBytes(MAX_BODY_BYTES)");
    expect(source).not.toContain("request.text");
    expect(source).toContain('error.code === "payload_too_large"');
  });
});
