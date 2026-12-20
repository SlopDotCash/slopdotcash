// spec/settlement/monthly.md, "A month's pay day is one fixed day of the following UTC month, after its cutoff and on a day every month has"
import { describe, expect, it } from "vitest";
import { formatPeriod, parsePeriod } from "../src/kernels/calendar.ts";

describe("calendar period parsing", () => {
  it("parses a period with surrounding space and refuses an impossible month", () => {
    expect(parsePeriod(" 2026-12 ")).toBe(202612);
    expect(parsePeriod("2026-12")).toBe(202612);
    expect(formatPeriod(202612 as never)).toBe("2026-12");
    expect(parsePeriod("2026-13")).toBeUndefined();
    expect(parsePeriod("2026-00")).toBeUndefined();
    expect(parsePeriod("")).toBeUndefined();
  });
});
