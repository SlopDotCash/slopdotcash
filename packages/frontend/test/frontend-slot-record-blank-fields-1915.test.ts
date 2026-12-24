import { describe, expect, it } from "vitest";
import { attemptOfText, textOfAttempt } from "../src/wallets/core/slots.ts";

describe("wallet slot record blanks", () => {
  it("reads a record with a blank attempt id or hash as unreadable", () => {
    const blankId = JSON.stringify({ attemptId: "   ", request: "req-1" });
    expect(attemptOfText(blankId)).toEqual({ identity: "", bytesId: blankId, hash: "", candidate: "" });
    const blankHash = JSON.stringify({ attemptId: "attempt-1", request: "req-1", hash: "  " });
    expect(attemptOfText(blankHash)).toEqual({ identity: "", bytesId: blankHash, hash: "", candidate: "" });
  });
  it("omits a blank hash when writing and keeps an ordinary record unchanged", () => {
    expect(JSON.parse(textOfAttempt({ identity: "attempt-1", bytesId: "req-1", hash: "  ", candidate: "" }))).toEqual({ attemptId: "attempt-1", request: "req-1" });
    const ordinary = JSON.stringify({ attemptId: "attempt-1", request: "req-1", hash: "0xabc" });
    expect(attemptOfText(ordinary)).toEqual({ identity: "attempt-1", bytesId: "req-1", hash: "0xabc", candidate: "" });
  });
});
