// spec/frontend/feePages.md, "Nothing is offered while the deposit is switched off, and a recorded deposit is still shown"
import { describe, expect, it } from "vitest";
import { checkedRecord, reportSubject, type FeeTerms } from "../src/screens/fee/record.ts";

const terms: FeeTerms = { networks: [], feeWallet: "", burn: "" };
const subject = reportSubject("sc_12345678");
const hash = `0x${"a".repeat(64)}`;
const body = (resolveTransaction: string) => ({
  item: subject!.item, due: [], askedAt: "2026-12-22T03:15:00.000Z",
  schema: "slop-report-deposit-v1", caseId: "sc_12345678", resolveTransaction,
});

describe("resolve transaction recording spelling", () => {
  it("shows a padded resolve transaction the same as an ordinary one", () => {
    expect(subject).toBeDefined();
    expect(checkedRecord(body(` ${hash} `), subject!, terms, undefined).shown.resolveTransaction).toBe(hash);
    expect(checkedRecord(body(` ${hash} `), subject!, terms, undefined).record)
      .toEqual(checkedRecord(body(hash), subject!, terms, undefined).record);
    expect(checkedRecord(body(hash), subject!, terms, undefined).record.ownRecord).toBe(true);
  });

  it("still reads a short hash as a record that is not its own", () => {
    expect(checkedRecord(body(" 0xabc "), subject!, terms, undefined).record.ownRecord).toBe(false);
  });
});
