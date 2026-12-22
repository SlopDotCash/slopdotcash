// spec/frontend/projections.md, "A month that is not Funded says it is unfunded, and an owner's own text adds no amount"
import { describe, expect, it } from "vitest";
import { withoutAmounts } from "../src/kernels/ownerText.ts";

describe("withoutAmounts currency or reward symbol before the number", () => {
  it.each([
    ["Build rooms. We pay USD 500 a month! Pick a task.", undefined, "Build rooms. Pick a task."],
    ["Build rooms. We pay USDG 2.5k every month. Pick a task.", undefined, "Build rooms. Pick a task."],
    ["Earn FLYAI 530k. Grow the brain.", "FLYAI", "Grow the brain."],
    ["Earn $FLYAI 530k. Grow the brain.", "FLYAI", "Grow the brain."],
  ] as const)("drops the amount sentence in %j", (text, symbol, expected) => {
    expect(withoutAmounts(text, symbol)).toBe(expected);
  });

  it.each([
    ["Fix issues #40 to #45 in 3 repositories. Uses $FLYAI.", "FLYAI"],
    ["Settles in USD across 3 networks. Build rooms.", undefined],
  ] as const)("keeps text that names no amount in %j", (text, symbol) => {
    expect(withoutAmounts(text, symbol)).toBe(text);
  });
});
