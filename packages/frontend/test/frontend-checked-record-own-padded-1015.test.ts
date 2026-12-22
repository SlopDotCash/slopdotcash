// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { checkedRecord, reportSubject, type FeeTerms } from "../src/screens/fee/record.ts";

const terms: FeeTerms = { networks: [], feeWallet: "", burn: "" };
const subject = reportSubject("sc_12345678");

describe("checked record recording spelling", () => {
  it("reads a padded record as its own record the same as an ordinary one", () => {
    expect(subject).toBeDefined();
    const ordinary = { item: subject!.item, due: [], askedAt: "2026-12-22T03:15:00.000Z", schema: "slop-report-deposit-v1", caseId: "sc_12345678" };
    const padded = { ...ordinary, item: ` ${subject!.item} `, schema: " slop-report-deposit-v1 ", caseId: " sc_12345678 " };
    expect(checkedRecord(padded, subject!, terms, undefined).record.ownRecord).toBe(true);
    expect(checkedRecord(padded, subject!, terms, undefined).record)
      .toEqual(checkedRecord(ordinary, subject!, terms, undefined).record);
  });

  it("still reads a record for a different case as not its own", () => {
    const other = { item: subject!.item, due: [], askedAt: "2026-12-22T03:15:00.000Z", schema: " slop-report-deposit-v1 ", caseId: " sc_87654321 " };
    expect(checkedRecord(other, subject!, terms, undefined).record.ownRecord).toBe(false);
  });
});
