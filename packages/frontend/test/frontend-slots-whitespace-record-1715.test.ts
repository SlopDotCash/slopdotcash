import { describe, expect, it } from "vitest";
import { attemptOfText, textOfAttempt, unreadableSlot } from "../src/wallets/core/slots.ts";

describe("a saved wallet attempt recorded with padding", () => {
  it("still reads back the trimmed identity, request and hash", () => {
    const text = JSON.stringify({ attemptId: " a1 ", request: " req-1 ", hash: " 0xabc ", candidate: "   " });
    expect(attemptOfText(text)).toEqual({ identity: "a1", bytesId: "req-1", hash: "0xabc", candidate: "" });
  });
  it("writes trimmed fields and drops a blank hash", () => {
    const text = textOfAttempt({ identity: " a1 ", bytesId: " req-1 ", hash: "  ", candidate: " c1 " });
    expect(JSON.parse(text)).toEqual({ attemptId: "a1", request: "req-1", candidate: "c1" });
    expect(attemptOfText(text).identity).toBe("a1");
  });
  it("treats a whitespace-only identity as unreadable, not a phantom attempt", () => {
    const attempt = attemptOfText(JSON.stringify({ attemptId: "  ", request: "req-1" }));
    expect(attempt.identity).toBe("");
    expect(unreadableSlot(attempt)).toBe(true);
  });
});
