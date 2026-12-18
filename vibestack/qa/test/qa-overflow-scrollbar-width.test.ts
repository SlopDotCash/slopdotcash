import { describe, expect, it } from "vitest";
import { OVERFLOW_CHECK_SCRIPT } from "../evidence.ts";

describe("OVERFLOW_CHECK_SCRIPT viewport width", () => {
  it("measures against the layout width, not the scrollbar-inclusive width", () => {
    expect(OVERFLOW_CHECK_SCRIPT).toContain("document.documentElement.clientWidth || window.innerWidth");
    expect(OVERFLOW_CHECK_SCRIPT).not.toContain("window.innerWidth || document.documentElement.clientWidth");
  });
});
