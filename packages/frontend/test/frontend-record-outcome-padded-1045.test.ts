// spec/frontend/feePages.md, "Nothing is offered while the deposit is switched off, and a recorded deposit is still shown"
import { describe, expect, it } from "vitest";
import { checkedRecord, reportSubject, type FeeTerms } from "../src/screens/fee/record.ts";

const terms: FeeTerms = { networks: [], feeWallet: "", burn: "" };
const subject = reportSubject("sc_12345678");
const body = (outcome: string) => ({
  item: subject!.item, due: [], askedAt: "2026-12-22T03:15:00.000Z",
  schema: "slop-report-deposit-v1", caseId: "sc_12345678", outcome,
});

describe("fee record outcome recording spelling", () => {
  it("reads a padded outcome the same as an ordinary one", () => {
    expect(subject).toBeDefined();
    expect(checkedRecord(body(" kept "), subject!, terms, undefined).shown.outcome).toBe("kept");
    expect(checkedRecord(body(" kept "), subject!, terms, undefined).record)
      .toEqual(checkedRecord(body("kept"), subject!, terms, undefined).record);
    expect(checkedRecord(body("kept"), subject!, terms, undefined).record.ownRecord).toBe(true);
  });

  it("still reads an unknown outcome as no outcome", () => {
    expect(checkedRecord(body(" keptt "), subject!, terms, undefined).shown.outcome).toBeNull();
    expect(checkedRecord(body(" keptt "), subject!, terms, undefined).record.ownRecord).toBe(false);
  });
});
