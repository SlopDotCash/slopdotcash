// spec/settlement/monthly.md, "The owner may finalize early; the coordinator freezes at the cutoff unless the default is off"
import { describe, expect, it } from "vitest";
import { formatPeriod, parsePeriod } from "../src/kernels/calendar.ts";

describe("period recording spelling", () => {
  it("names a padded month the same as an ordinary one", () => {
    const ordinary = parsePeriod("2026-12");
    expect(ordinary).toBeDefined();
    expect(parsePeriod(" 2026-12 ")).toBe(ordinary);
    expect(formatPeriod(parsePeriod(" 2026-12 ")!)).toBe("2026-12");
  });

  it("still names an ordinary month as before", () => {
    expect(formatPeriod(parsePeriod("2026-01")!)).toBe("2026-01");
    expect(parsePeriod("2026-13")).toBeUndefined();
    expect(parsePeriod("not-a-month")).toBeUndefined();
  });
});
