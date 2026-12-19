// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { formatDate } from "../src/screens/projects/summary.ts";

describe("formatDate", () => {
  it("refuses a calendar day that does not exist instead of showing the next month", () => {
    expect(() => formatDate("2026-02-30T00:00:00.000Z")).toThrow(RangeError);
    expect(() => formatDate("2026-04-31")).toThrow(RangeError);
    expect(() => formatDate("2026-12-12T24:00:00.000Z")).toThrow(RangeError);
    expect(formatDate("2024-02-29T00:00:00.000Z")).toBe("29 Feb 2024");
    expect(formatDate("2026-12-12T00:00:00.000Z")).toBe("12 Dec 2026");
  });
});
