import { describe, expect, it } from "vitest";
import { formatBaseUnits } from "../src/program/amounts.ts";
describe("padded base amount", () => {
  it("a padded base-unit amount still formats", () => {
    expect(formatBaseUnits(" 1234567 ", 6)).toBe("1.234567");
    expect(formatBaseUnits("1234567", 6)).toBe("1.234567");
    expect(formatBaseUnits(" ", 6)).toBeUndefined();
    expect(formatBaseUnits("1.5", 6)).toBeUndefined();
  });
});
