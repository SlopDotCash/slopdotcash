// spec/security/screening.md, "The fixed private route treats missing and partial provider evidence as unavailable"
import { assert, describe, it } from "@effect/vitest";
import { screeningProposal } from "../src/analysis/proposals.vibe";

const citation = 'spec/security/screening.md, "The fixed private route treats missing and partial provider evidence as unavailable"';

describe(`security screening proposal duplicates (${citation})`, () => {
  it("refuses a screening answer whose duplicateCaseIds is missing or not an array", () => {
    const prior = new Set(["case-1"]);
    assert.strictEqual(screeningProposal('{"decision":"legitimate","reason":"ok"}', prior), undefined);
    assert.strictEqual(
      screeningProposal('{"decision":"legitimate","reason":"ok","duplicateCaseIds":"case-1"}', prior),
      undefined,
    );
    assert.strictEqual(
      screeningProposal('{"decision":"legitimate","reason":"ok","duplicateCaseIds":null}', prior),
      undefined,
    );
  });

  it("keeps filtering a listed duplicateCaseIds array to the prior cases", () => {
    const proposal = screeningProposal(
      '{"decision":"legitimate","reason":"ok","duplicateCaseIds":["case-1","case-2",42]}',
      new Set(["case-1"]),
    );
    assert.deepStrictEqual(proposal?.duplicateCaseIds, ["case-1"]);
  });
});
