import { describe, expect, it } from "vitest";
import { dayText } from "../src/backup/days.ts";
describe("unreadable backup day", () => {
  it("an unreadable backup day names no date text", () => {
    expect(dayText(Number.NaN)).toBe("");
    expect(dayText(1.5)).toBe("");
    expect(dayText(0)).toBe("1970-01-01");
    expect(dayText(1)).toBe("1970-01-02");
  });
});
