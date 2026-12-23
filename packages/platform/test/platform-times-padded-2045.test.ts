// spec/backend/identity.md, "Time advances and the hourly job removes only expired rows"
import { describe, expect, it } from "vitest";
import { millisFromIso } from "../src/times.ts";
describe("recorded timestamp padded with spaces", () => {
  it("still reads a padded timestamp as its instant", () => {
    expect(millisFromIso(" 2026-12-23T00:00:00.000Z ")).toBe(Date.UTC(2026, 11, 23));
    expect(millisFromIso("\t2026-12-23T12:30:00.000Z\n")).toBe(Date.UTC(2026, 11, 23, 12, 30));
  });
  it("still reads a canonical timestamp and refuses an invalid or blank one", () => {
    expect(millisFromIso("2026-12-23T00:00:00.000Z")).toBe(Date.UTC(2026, 11, 23));
    expect(Number.isNaN(millisFromIso(" not-a-date "))).toBe(true);
    expect(Number.isNaN(millisFromIso(""))).toBe(true);
  });
});
