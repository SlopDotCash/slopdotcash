import { describe, expect, it } from "vitest";
import { parsePeriod } from "../src/kernels/calendar.ts";

describe("periods", () => {
  it("reads a padded period as the month", () => {
    expect(parsePeriod(" 2026-12 ")).toBe(202612);
    expect(parsePeriod("2026-13")).toBeUndefined();
    expect(parsePeriod("  ")).toBeUndefined();
  });
});
