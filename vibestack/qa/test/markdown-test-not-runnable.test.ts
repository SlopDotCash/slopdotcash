import { describe, expect, it } from "vitest";
import { isRunnableTestPath } from "../stories.ts";

describe("isRunnableTestPath", () => {
  it("a markdown or json file named like a test is not runnable", () => {
    expect(isRunnableTestPath("test/foo.test.md")).toBe(false);
    expect(isRunnableTestPath("src/foo.spec.json")).toBe(false);
  });

  it("code test files are still runnable", () => {
    expect(isRunnableTestPath("test/foo.test.ts")).toBe(true);
    expect(isRunnableTestPath("src/foo.spec.tsx")).toBe(true);
  });
});
