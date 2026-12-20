// spec/frontend/presentation.md, "A row's age reads as now, minutes or hours for a day and then as its date"
import { describe, expect, it } from "vitest";
import { formatDateTime } from "../src/app/format.ts";

describe("formatDateTime instant spelling", () => {
  it("formats an instant whose t and z are lowercase", () => {
    expect(formatDateTime("2026-12-20t10:30:00z")).toBe(formatDateTime("2026-12-20T10:30:00Z"));
    expect(formatDateTime("2026-12-20t10:30:00z")).not.toBe("—");
  });

  it("still refuses an impossible date", () => {
    expect(formatDateTime("2026-02-30t10:30:00z")).toBe("—");
    expect(formatDateTime("not a date")).toBe("—");
  });
});
