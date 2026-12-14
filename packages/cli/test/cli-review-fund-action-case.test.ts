// spec/settlement/reviewFund.md, "Story: Pay a flat fee for each qualifying review decision"
import { describe, expect, it } from "vitest";
import { reviewFundActionOf, reviewFundSlugOf } from "../src/commands/reviewFund.ts";

const citation = `spec/settlement/reviewFund.md, "Story: Pay a flat fee for each qualifying review decision"`

describe("reviewFundActionOf", () => {
  it(`reads the review-fund action and slugs in any letter case (${citation})`, () => {
    expect(["list", "LIST", " Report ", "receipt", "show", undefined].map((value) => reviewFundActionOf(value))).toEqual(["list", "list", "report", "receipt", undefined, undefined]);
    expect(["slop", " SLOP ", "Review-Fund", undefined].map((value) => reviewFundSlugOf(value))).toEqual(["slop", "slop", "review-fund", ""]);
  })
})
