// spec/points/journal.md, "Story: Preserve accepted work and correct unpaid attribution"
import { describe, expect, it } from "vitest";
import { isRecognizedTestFile, materialTestStats } from "../src/kernels/scoring/legacyV2.ts";

describe("isRecognizedTestFile", () => {
  it("recognizes the pytest test_ prefix outside a test directory", () => {
    expect(isRecognizedTestFile("src/test_parser.py")).toBe(true);
    expect(isRecognizedTestFile("test_parser.py")).toBe(true);
    expect(isRecognizedTestFile("src/testdata.py")).toBe(false);
    expect(isRecognizedTestFile("src/test_parser.ts")).toBe(false);
    expect(materialTestStats([{ path: "src/test_parser.py", additions: 40, deletions: 2 }])).toEqual({
      additions: 40,
      churn: 42,
    });
  });
});
