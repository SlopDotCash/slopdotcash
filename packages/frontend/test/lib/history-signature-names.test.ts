// spec/frontend/walletAttempt.md, "Recovery and settlement use the saved record of the signed-in account only"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { HistorySignature } from "../../src/wallets/bounty/records.schema.ts";

const decode = Schema.decodeUnknownResult(HistorySignature);
const entry = (message: unknown, signature: unknown) => ({ message, signature });

it("reads a saved history signature naming its message and signature", () => {
  expect(Result.isSuccess(decode(entry("Sign to recover the saved attempt", "abc123")))).toBe(true);
  expect(Result.isSuccess(decode(entry("Line one\nLine two", "abc123")))).toBe(true);
});

it("refuses a saved history signature with an unnamed or padded message or signature", () => {
  for (const bad of ["", " ", " Sign to recover", "Sign to recover ", "\n"]) {
    expect(Result.isSuccess(decode(entry(bad, "abc123")))).toBe(false);
  }
  for (const bad of ["", " ", " abc123", "abc123 ", "abc 123"]) {
    expect(Result.isSuccess(decode(entry("Sign to recover the saved attempt", bad)))).toBe(false);
  }
});
