// spec/frontend/presentation.md, "A row's age reads as now, minutes or hours for a day and then as its date"
import { describe, expect, it } from "vitest";
import { formatDateTime } from "../src/app/format.ts";

describe("stored instant spelling", () => {
  it("shows a lowercase t and z instant like its capitalised spelling", () => {
    expect(formatDateTime("2026-12-21t13:05:00z")).toBe(formatDateTime("2026-12-21T13:05:00Z"));
    expect(formatDateTime("2026-12-21t13:05:00z")).not.toBe("—");
  });

  it("still refuses an impossible date and shows an ordinary instant", () => {
    expect(formatDateTime("2026-02-29t13:05:00z")).toBe("—");
    expect(formatDateTime("2026-12-21T13:05:00Z")).toContain("2026");
  });
});
