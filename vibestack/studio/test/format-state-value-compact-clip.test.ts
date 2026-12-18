import { describe, expect, it } from "vitest";
import { formatStateValue } from "../src/page/componentsModel.ts";

describe("formatStateValue", () => {
  it("clips a long string in compact form too", () => {
    const shown = formatStateValue("x".repeat(100), true);
    expect(shown.length).toBeLessThanOrEqual(25);
    expect(shown.endsWith("…")).toBe(true);
  });
  it("keeps short strings whole", () => {
    expect(formatStateValue("ready", true)).toBe("ready");
    expect(formatStateValue("ready")).toBe("ready");
  });
});
