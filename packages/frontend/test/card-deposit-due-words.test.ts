// spec/slopbot/cardDeposits.md, "Every paid deposit gets one outcome, kept only for a confirmed rejection, and every doubt refunds"
import { describe, expect, it } from "vitest";
import { pullWord } from "../src/screens/cards/text.ts";

const pull = (deposit: "held" | "refund-due" | "kept-due" | "sent-back" | "kept") => ({
  number: 1,
  login: "ada",
  askedAt: "2026-12-24T00:00:00.000Z",
  amountMinor: 500,
  chargesAfter: null,
  shown: "OwesNothing" as const,
  mayWaive: false,
  deposit,
});

describe("A deposit outcome that is only due is not shown as sent", () => {
  it("names refund-due and kept-due apart from the finished outcomes", () => {
    expect([
      pullWord(pull("refund-due")),
      pullWord(pull("kept-due")),
      pullWord(pull("sent-back")),
      pullWord(pull("kept")),
    ]).toEqual(["Deposit to be sent back", "Deposit to be kept", "Deposit sent back", "Deposit kept"]);
  });
});
