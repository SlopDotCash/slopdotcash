// spec/frontend/walletAttempt.md, "A wallet prompt starts only after storage creates an empty slot"
import { describe, expect, it } from "vitest";
import { attemptOfText, textOfAttempt, unreadableSlot } from "../src/wallets/core/slots.ts";

describe("empty attempt slot", () => {
  it("an empty attempt reads back empty, not unreadable", () => {
    const empty = { identity: "", bytesId: "", hash: "", candidate: "" };
    expect(attemptOfText(textOfAttempt(empty))).toEqual(empty);
    expect(unreadableSlot(attemptOfText(textOfAttempt(empty)))).toBe(false);
  });
  it("real and unreadable slots still read as themselves", () => {
    const attempt = { identity: "a1", bytesId: "r1", hash: "", candidate: "" };
    expect(attemptOfText(textOfAttempt(attempt))).toEqual(attempt);
    expect(unreadableSlot(attemptOfText("garbage"))).toBe(true);
  });
});
