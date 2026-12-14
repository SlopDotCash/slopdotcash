// spec/slopbot/workUnits.md, "A claim is one changed path in one commit and belongs to its first accepted carrier"
import { describe, expect, it } from "vitest";
import { selectAcceptedCommitIndices } from "../src/value/workUnits/selection.ts";

describe("accepted commit selection", () => {
  it("accepts a root or single-parent commit and a resolved merge", () => {
    const commits = [{ sha: "a", parentCount: 0 }, { sha: "b", parentCount: 1 }, { sha: "c", parentCount: 2 }];
    expect(selectAcceptedCommitIndices(commits, ["c"], false, [])).toEqual([0, 1, 2]);
    expect(selectAcceptedCommitIndices(commits, [], false, [])).toEqual([0, 1]);
  });

  it("does not accept a commit whose parent count is negative, fractional or NaN", () => {
    const commits = [{ sha: "a", parentCount: -1 }, { sha: "b", parentCount: 0.5 }, { sha: "c", parentCount: Number.NaN }];
    expect(selectAcceptedCommitIndices(commits, [], false, [])).toEqual([]);
  });
});
