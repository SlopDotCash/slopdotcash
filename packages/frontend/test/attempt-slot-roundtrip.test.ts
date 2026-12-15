// spec/frontend/walletAttempt.md, "A late wallet reply changes only the slot that still holds its own attempt"
import { describe, expect, it } from "vitest";
import { attemptOfText, textOfAttempt } from "../src/wallets/core/slots.ts";

describe("wallet attempt slot text", () => {
  it("round-trips an attempt with an empty identity or request", () => {
    for (const attempt of [
      { identity: "", bytesId: "req-1", hash: "", candidate: "" },
      { identity: "id-1", bytesId: "", hash: "", candidate: "" },
      { identity: "", bytesId: "", hash: "", candidate: "" },
      { identity: "id-1", bytesId: "req-1", hash: "0xabc", candidate: "" },
    ]) expect(attemptOfText(textOfAttempt(attempt))).toEqual(attempt);
  });

  it("still treats plain legacy text as an unreadable bytes id", () => {
    expect(attemptOfText("legacy-request")).toEqual({ identity: "", bytesId: "legacy-request", hash: "", candidate: "" });
  });
});
