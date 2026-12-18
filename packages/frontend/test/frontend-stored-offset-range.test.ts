// spec/frontend/presentation.md, "A row's age reads as now, minutes or hours for a day and then as its date"
import { describe, expect, it } from "vitest";
import { formatDateTime } from "../src/app/format.ts";

describe("stored timestamp offset range", () => {
  it("shows offsets inside the civil time zone range and dashes beyond it", () => {
    expect(formatDateTime("2026-12-10T04:28:00+14:00")).toBe("Dec 9, 2026, 14:28 UTC");
    expect(formatDateTime("2026-12-10T04:28:00-12:00")).toBe("Dec 10, 2026, 16:28 UTC");
    expect(formatDateTime("2026-12-10T04:28:00+14:01")).toBe("—");
    expect(formatDateTime("2026-12-10T04:28:00+23:59")).toBe("—");
    expect(formatDateTime("2026-12-10T04:28:00-12:01")).toBe("—");
    expect(formatDateTime("2026-12-10T04:28:00-23:59")).toBe("—");
  });
});
