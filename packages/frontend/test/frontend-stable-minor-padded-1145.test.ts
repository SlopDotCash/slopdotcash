// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { defaultMinor } from "@repo/backend/client";
import { checkedRecord, pullRequestSubject, type FeeTerms } from "../src/screens/fee/record.ts";

const terms: FeeTerms = { networks: [], feeWallet: "", burn: "" };
const subject = pullRequestSubject("123456", 7);
const body = (stableMinor: string) => ({
  item: subject!.item, due: [], askedAt: "2026-12-22T04:45:00.000Z",
  schema: "slop-submission-fee-item-v1", repositoryId: "123456", pullNumber: 7, stableMinor,
});

describe("stable fee recording spelling", () => {
  it("reads a padded stable fee the same as an ordinary one", () => {
    expect(subject).toBeDefined();
    expect(checkedRecord(body(` ${defaultMinor} `), subject!, terms, undefined))
      .toEqual(checkedRecord(body(defaultMinor), subject!, terms, undefined));
    expect(checkedRecord(body(defaultMinor), subject!, terms, undefined).record.stableInLimits).toBe(true);
  });

  it("still reads a fee that is not a fee as out of limits", () => {
    expect(checkedRecord(body(" not-a-fee "), subject!, terms, undefined).record.stableInLimits).toBe(false);
  });
});
