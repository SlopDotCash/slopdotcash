import { describe, expect, it } from "vitest";
import { connectedLabels } from "../src/corrections/apply/proofs.ts";
describe("connected labels", () => {
  it("impossible inputs connect nothing", () => {
    expect(connectedLabels(3, [5, 1], [0, 0], 1)).toEqual([0, 1, 2]);
    expect(connectedLabels(2.5, [], [], 0)).toEqual([]);
    expect(connectedLabels(3, [0, 1], [0, 9], 1)).toEqual([0, 1, 2]);
  });
  it("a shared source still connects its members", () => {
    expect(connectedLabels(3, [0, 1], [0, 0], 1)).toEqual([0, 0, 2]);
  });
});
