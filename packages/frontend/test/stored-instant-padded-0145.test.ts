// spec/frontend/presentation.md, "A row's age reads as now, minutes or hours for a day and then as its date"
import { describe, expect, it } from "vitest";
import { formatDateTime } from "../src/app/format.ts";

describe("stored instant spelling", () => {
  it("reads a padded instant and lower-case markers as the same date", () => {
    const ordinary = formatDateTime("2026-12-21T10:30:00.000Z");
    expect(ordinary).not.toBe("—");
    expect(formatDateTime(" 2026-12-21T10:30:00.000Z ")).toBe(ordinary);
    expect(formatDateTime("2026-12-21t10:30:00.000z")).toBe(ordinary);
  });

  it("still shows no date for an instant that is not a real date", () => {
    expect(formatDateTime("2026-02-30T10:30:00.000Z")).toBe("—");
    expect(formatDateTime("not a date")).toBe("—");
  });
});
