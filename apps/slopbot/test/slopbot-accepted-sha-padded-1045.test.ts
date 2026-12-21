// spec/slopbot/workUnits.md, "A claim is one changed path in one commit and belongs to its first accepted carrier"
import { describe, expect, it } from "vitest";
import { containsString, selectAcceptedCommitIndices } from "../src/value/workUnits/selection.ts";

describe("accepted sha reading", () => {
  it("matches a padded accepted sha to that commit", () => {
    expect(containsString([" abc "], "abc")).toBe(true);
    expect(containsString(["abc"], " abc ")).toBe(true);
    expect(containsString([" abc "], "abd")).toBe(false);
    expect(containsString([" "], "")).toBe(false);
    expect(selectAcceptedCommitIndices([{ sha: "abc", parentCount: 2 }], [" abc "], false, [])).toEqual([0]);
  });
});
