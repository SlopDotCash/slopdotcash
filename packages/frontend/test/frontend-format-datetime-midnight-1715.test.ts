// spec/frontend/presentation.md, "A row's age reads as now, minutes or hours for a day and then as its date"
import { describe, expect, it } from "vitest";
import { formatDateTime } from "../src/app/format.ts";

describe("formatDateTime at UTC midnight", () => {
  it("shows 00, never 24", () => {
    expect(formatDateTime("2026-12-10T00:05:00.000Z")).toBe("Dec 10, 2026, 00:05 UTC");
    expect(formatDateTime("2026-12-10T00:00:00.000Z")).toBe("Dec 10, 2026, 00:00 UTC");
    expect(formatDateTime("2026-12-10T13:05:00.000Z")).toBe("Dec 10, 2026, 13:05 UTC");
  });
});
