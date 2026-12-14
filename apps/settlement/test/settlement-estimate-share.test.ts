// spec/settlement/prizePots.md, "At most the 500 highest weights share the free balance"
import { expect, test } from "vitest";
import { estimateShare } from "../src/prizes/splitList.ts";

test('an estimated share never exceeds the stated pool (spec/settlement/prizePots.md, "At most the 500 highest weights share the free balance")', () => {
  expect(estimateShare("1000", 150, 100)).toBe("1000");
  expect(estimateShare("1000", 100, 100)).toBe("1000");
  expect(estimateShare("1000", 25, 100)).toBe("250");
  expect(estimateShare("1000", 0, 100)).toBe("0");
});
