// spec/settlement/monthly.md, "The owner may finalize early; the coordinator freezes at the cutoff unless the default is off"
import { describe, expect, it } from "vitest";
import { formatPeriod, parsePeriod } from "../src/kernels/calendar.ts";

describe("period spelling reading", () => {
  it("reads a padded, underscored or single-digit-month period as that month", () => {
    expect(parsePeriod("2026-12")).toBe(202612);
    expect(parsePeriod(" 2026-12 ")).toBe(202612);
    expect(parsePeriod("2026_1")).toBe(202601);
    expect(formatPeriod(parsePeriod("2026_1") as never)).toBe("2026-01");
    expect(parsePeriod("2026-13")).toBeUndefined();
    expect(parsePeriod("2026-00")).toBeUndefined();
    expect(parsePeriod("Dec 2026")).toBeUndefined();
  });
});
