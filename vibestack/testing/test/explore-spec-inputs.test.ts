import { describe, expect, it } from "vitest";
import { isExploreExcludedPath } from "../../explore.ts";

describe("isExploreExcludedPath spec files", () => {
  it("excludes .spec. files and Rust _test files like .test. files", () => {
    expect(isExploreExcludedPath("src/app.spec.ts")).toBe(true);
    expect(isExploreExcludedPath("src/app.spec.tsx")).toBe(true);
    expect(isExploreExcludedPath("src/widget_test.rs")).toBe(true);
    expect(isExploreExcludedPath("src/app.test.ts")).toBe(true);
    expect(isExploreExcludedPath("src/app.ts")).toBe(false);
    expect(isExploreExcludedPath("src/spec.ts")).toBe(false);
    expect(isExploreExcludedPath("src/widget.rs")).toBe(false);
  });
});
