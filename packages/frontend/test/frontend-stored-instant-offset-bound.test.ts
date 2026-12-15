// spec/frontend/presentation.md, "A row's age reads as now, minutes or hours for a day and then as its date"
import { describe, expect, it } from "vitest";
import { formatDateTime } from "../src/app/format.ts";

describe("formatDateTime timezone offset bound", () => {
  it("shows no date past the last timezone offset", () => {
    expect(formatDateTime("2026-12-10T04:28:00+14:01")).toBe("—");
    expect(formatDateTime("2026-12-10T04:28:00+23:59")).toBe("—");
    expect(formatDateTime("2026-12-10T04:28:00-15:00")).toBe("—");
  });
  it("still shows real offsets and Z", () => {
    expect(formatDateTime("2026-12-10T04:28:00+14:00")).toBe("Dec 9, 2026, 14:28 UTC");
    expect(formatDateTime("2026-12-10T04:28:00.000Z")).toBe("Dec 10, 2026, 04:28 UTC");
  });
});
