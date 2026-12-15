import { describe, expect, it } from "vitest";
import { isRunnableTestPath } from "../stories.ts";

describe("isRunnableTestPath", () => {
  it("does not call a helper or a non-code test file runnable", () => {
    expect(isRunnableTestPath("tests/common/mod.rs")).toBe(false);
    expect(isRunnableTestPath("tests/common/helper.rs")).toBe(false);
    expect(isRunnableTestPath("src/foo.test.md")).toBe(false);
    expect(isRunnableTestPath("test/foo.test.json")).toBe(false);
  });

  it("still recognises runnable tests", () => {
    expect(isRunnableTestPath("tests/api.rs")).toBe(true);
    expect(isRunnableTestPath("tests/api/main.rs")).toBe(true);
    expect(isRunnableTestPath("src/foo.test.ts")).toBe(true);
    expect(isRunnableTestPath("src/foo.spec.tsx")).toBe(true);
    expect(isRunnableTestPath("test/app.test.vibe")).toBe(true);
  });
});
