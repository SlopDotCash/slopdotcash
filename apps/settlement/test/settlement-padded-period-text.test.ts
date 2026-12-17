import { describe, expect, it } from "vitest";
import { parsePeriod } from "../src/kernels/calendar.ts";
describe("padded period text", () => {
  it("a padded period still names its month", () => {
    expect(parsePeriod(" 2026-12 ")).toBe(parsePeriod("2026-12"));
    expect(parsePeriod(" 2026-12 ")).toBe(202612);
    expect(parsePeriod("2026-13")).toBeUndefined();
  });
});
