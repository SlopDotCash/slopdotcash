// spec/points/corrections.md, "A historical source retains its original carrier and every successor"
import { describe, expect, it } from "vitest";
import { connectedLabels } from "../src/corrections/apply/proofs.ts";

describe("connected candidate labels", () => {
  it("gives candidates that share a source the same label", () => {
    expect(connectedLabels(3, [0, 1, 2], [0, 0, 1], 2)).toEqual([0, 0, 2]);
  });

  it("ignores a member or source outside the candidate and source ranges", () => {
    expect(connectedLabels(3, [0, 9, 1, -1, 2], [0, 0, 0, 0, 0.5], 1)).toEqual([0, 0, 2]);
    expect(connectedLabels(3, [0, 1], [0, 7], 1)).toEqual([0, 1, 2]);
  });

  it("names a whole number of candidates", () => {
    expect(connectedLabels(2.5, [], [], 0)).toEqual([0, 1]);
    expect(connectedLabels(Number.NaN, [], [], 0)).toEqual([]);
  });
});
