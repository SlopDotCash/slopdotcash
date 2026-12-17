// spec/settlement/monthly.md, "A month's pay day is one fixed day of the following UTC month, after its cutoff and on a day every month has"
import { describe, expect, it } from "vitest";
import { parsePeriod } from "../src/kernels/calendar.ts";

describe("parsePeriod whitespace", () => {
  it("parses a period spelled with surrounding whitespace", () => {
    expect(parsePeriod(" 2026-12\n")).toBe(202612);
    expect(parsePeriod("2026-12")).toBe(202612);
  });
  it("still refuses a month that does not exist", () => {
    expect(parsePeriod(" 2026-13 ")).toBeUndefined();
    expect(parsePeriod("   ")).toBeUndefined();
  });
});
