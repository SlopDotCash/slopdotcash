import { describe, expect, it } from "vitest";
import { isComponentSource } from "../analyze.ts";

describe("isComponentSource", () => {
  it("skips hidden component files, not only hidden directories", () => {
    expect(isComponentSource("src/.Hidden.tsx")).toBe(false);
    expect(isComponentSource(".Hidden.tsx")).toBe(false);
  });
  it("keeps ordinary sources and the existing skips", () => {
    expect(isComponentSource("src/Button.tsx")).toBe(true);
    expect(isComponentSource("src/foo.bar.tsx")).toBe(true);
    expect(isComponentSource("src/.cache/Button.tsx")).toBe(false);
    expect(isComponentSource("src/Button.test.tsx")).toBe(false);
  });
});
