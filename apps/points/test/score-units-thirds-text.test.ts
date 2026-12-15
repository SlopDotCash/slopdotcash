// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { expect, test } from "vitest";
import { MAX_POINTS, thirdsText } from "../src/client/units/scoreUnits.ts";

test("thirds text reads a valid points count in thirds", () => {
  expect(thirdsText(0)).toBe("0");
  expect(thirdsText(15)).toBe("1.5");
  expect(thirdsText(MAX_POINTS)).toBe("900719925474099.1");
});

test("thirds text reads an unusable points count as zero instead of looping or inventing digits", () => {
  expect(thirdsText(Number.POSITIVE_INFINITY)).toBe("0");
  expect(thirdsText(Number.NaN)).toBe("0");
  expect(thirdsText(-15)).toBe("0");
  expect(thirdsText(15.5)).toBe("0");
  expect(thirdsText(MAX_POINTS + 1)).toBe("0");
});
