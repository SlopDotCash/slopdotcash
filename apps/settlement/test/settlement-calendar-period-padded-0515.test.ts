// spec/settlement/monthly.md, "A month's pay day is one fixed day of the following UTC month, after its cutoff and on a day every month has"
import { describe, expect, it } from "vitest";
import { formatPeriod, parsePeriod } from "../src/kernels/calendar.ts";

describe("period recording spelling", () => {
  it("names a padded period the same as an ordinary one", () => {
    expect(parsePeriod(" 2026-12 ")).toBe(parsePeriod("2026-12"));
    expect(formatPeriod(parsePeriod(" 2026-12 ")!)).toBe("2026-12");
  });

  it("still names an ordinary period as before", () => {
    expect(parsePeriod("2026-12")).toBe(202612);
    expect(parsePeriod("2026-13")).toBeUndefined();
    expect(parsePeriod(" 2026-00 ")).toBeUndefined();
    expect(parsePeriod("not a period")).toBeUndefined();
  });
});
