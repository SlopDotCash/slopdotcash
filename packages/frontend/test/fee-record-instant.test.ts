// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { checkedRecord, reportSubject } from "../src/screens/fee/record.ts";
import { publishedTerms } from "../src/wallets/fee/feeCalls.ts";

const caseId = "sc_12345678";
const subject = reportSubject(caseId);

function ownRecord(askedAt: string): boolean {
  if (subject === undefined) throw new Error("report subject must exist");
  const body = {
    schema: "slop-report-deposit-v1",
    caseId,
    item: subject.item,
    askedAt,
    due: [],
    paid: null,
    outcome: null,
    outcomeAt: null,
    resolveTransaction: null,
  };
  return checkedRecord(body, subject, publishedTerms, undefined).record.ownRecord;
}

describe("fee record instants", () => {
  it(`a record asked at a real ISO instant is its own record (spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms")`, () => {
    expect(ownRecord("2026-12-25T10:00:00.000Z")).toBe(true);
    expect(ownRecord("2024-02-29T23:59:59+07:00")).toBe(true);
  });

  it(`a record asked on a day that does not exist is not its own record (spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms")`, () => {
    expect(ownRecord("2026-02-30T00:00:00.000Z")).toBe(false);
    expect(ownRecord("2025-02-29T00:00:00.000Z")).toBe(false);
    expect(ownRecord("2026-12-25T24:00:00.000Z")).toBe(false);
  });

  it(`a record asked at a non-ISO date text is not its own record (spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms")`, () => {
    expect(ownRecord("Dec 25 2026")).toBe(false);
    expect(ownRecord("2026-12-25")).toBe(false);
  });
});
