// spec/slopbot/workUnits.md, "A claim is one changed path in one commit and belongs to its first accepted carrier"
import { describe, expect, it } from "vitest";
import { selectAcceptedCommitIndices } from "../src/value/workUnits/selection.ts";

describe("selectAcceptedCommitIndices parent count", () => {
  it("accepts no commit naming an impossible parent count as a non-merge", () => {
    const commits = [
      { sha: "a", parentCount: -1 },
      { sha: "b", parentCount: 0.5 },
      { sha: "c", parentCount: Number.NaN },
    ];
    expect(selectAcceptedCommitIndices(commits, [], false, [])).toEqual([]);
  });
  it("still accepts root and single-parent commits, and resolved merges", () => {
    const commits = [
      { sha: "a", parentCount: 0 },
      { sha: "b", parentCount: 1 },
      { sha: "c", parentCount: 2 },
      { sha: "d", parentCount: 3 },
    ];
    expect(selectAcceptedCommitIndices(commits, ["d"], false, [])).toEqual([0, 1, 3]);
  });
});
