import { describe, expect, test } from "vitest";
import { isRecognizedTestFile } from "../src/kernels/scoring/legacyV2.ts";

describe("test files named exactly test or spec inside a directory", () => {
  test("a slash before the stem counts like a dot, underscore or dash", () => {
    expect(isRecognizedTestFile("src/test.ts")).toBe(true);
    expect(isRecognizedTestFile("src/spec.tsx")).toBe(true);
    expect(isRecognizedTestFile("packages/cli/test.ts")).toBe(true);
  });

  test("names merely ending in the letters test or spec still do not count", () => {
    expect(isRecognizedTestFile("src/contest.ts")).toBe(false);
    expect(isRecognizedTestFile("src/latest.ts")).toBe(false);
    expect(isRecognizedTestFile("src/test-utils.ts")).toBe(false);
    expect(isRecognizedTestFile("foo.test.ts")).toBe(true);
    expect(isRecognizedTestFile("test.ts")).toBe(true);
  });
});
