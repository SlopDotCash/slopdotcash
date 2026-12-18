// spec/frontend/walletAttempt.md, "Recovery and settlement use the saved record of the signed-in account only"
import { describe, expect, it } from "vitest";
import { attemptOfText, textOfAttempt, unreadableSlot } from "../src/wallets/core/slots.ts";

describe("wallet attempt slot text", () => {
  it("reads back an attempt that holds a request but no identity yet", () => {
    const attempt = { identity: "", bytesId: "request-1", hash: "0xabc", candidate: "candidate-1" };
    expect(attemptOfText(textOfAttempt(attempt))).toEqual(attempt);
  });

  it("reads back an attempt that holds an identity but no request yet", () => {
    const attempt = { identity: "attempt-1", bytesId: "", hash: "", candidate: "" };
    expect(attemptOfText(textOfAttempt(attempt))).toEqual(attempt);
  });

  it("still treats a record naming neither an attempt nor a request as unreadable", () => {
    const text = JSON.stringify({ attemptId: "", request: "" });
    expect(unreadableSlot(attemptOfText(text))).toBe(true);
  });
});
