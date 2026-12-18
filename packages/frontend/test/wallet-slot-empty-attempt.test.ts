// spec/frontend/walletAttempt.md, "A wallet prompt starts only after storage creates an empty slot"
import { describe, expect, it } from "vitest";
import { attemptOfText, textOfAttempt, unreadableSlot } from "../src/wallets/core/slots.ts";

describe("an attempt with no identity or request", () => {
  it("writes no slot record and reads back as the empty attempt", () => {
    const empty = { identity: "", bytesId: "", hash: "", candidate: "" };
    expect(textOfAttempt(empty)).toBe("");
    expect(attemptOfText(textOfAttempt(empty))).toEqual(empty);
    expect(unreadableSlot(attemptOfText(textOfAttempt(empty)))).toBe(false);
    expect(textOfAttempt({ ...empty, identity: "attempt-1" })).toBe("");
    expect(textOfAttempt({ ...empty, bytesId: "request-1" })).toBe("");
  });

  it("a named attempt still round-trips", () => {
    const attempt = { identity: "attempt-1", bytesId: "request-1", hash: "0xabc", candidate: "" };
    expect(attemptOfText(textOfAttempt(attempt))).toEqual(attempt);
  });
});
