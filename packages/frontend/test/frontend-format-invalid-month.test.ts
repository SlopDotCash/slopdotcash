// spec/frontend/views.md, "Cycle archive filters keep only selections that a published cycle supports"
import { describe, expect, it } from "vitest";
import { formatDate, formatMonth } from "../src/screens/projects/summary.ts";

describe("formatting a stored month or date that is not real", () => {
  it("shows an unreal cycle month as written instead of throwing", () => {
    expect(formatMonth("2026-13")).toBe("2026-13");
    expect(formatMonth("garbage")).toBe("garbage");
    expect(formatMonth("2026-12")).toBe("December 2026");
  });

  it("shows a dash for an unreal date instead of throwing", () => {
    expect(formatDate("not-a-date")).toBe("—");
    expect(formatDate("2026-12-03T00:00:00.000Z")).toBe("Dec 3, 2026");
  });
});
