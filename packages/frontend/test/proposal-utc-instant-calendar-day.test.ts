// spec/backend/projects.md, "An external prize opens through self-service with its rules, its event window and its founder's pledge, before the event starts"
import { describe, expect, it } from "vitest";
import { parseUtcInstant } from "../src/screens/setup/proposal/form.ts";

describe("parseUtcInstant calendar day", () => {
  it.each([
    "2026-02-30T10:00",
    "2026-02-29T10:00",
    "2026-04-31T10:00",
    "2026-02-30T10:00:00.000Z",
  ])("rejects the nonexistent calendar day %j instead of rolling into the next month", (value) => {
    expect(parseUtcInstant(value)).toBeUndefined();
  });

  it.each([
    ["2024-02-29T10:00", "2024-02-29T10:00:00.000Z"],
    ["2026-12-01T00:00", "2026-12-01T00:00:00.000Z"],
    ["2026-12-15T00:00:30", "2026-12-15T00:00:30.000Z"],
    ["2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
  ])("keeps the valid UTC instant %j", (value, expected) => {
    expect(parseUtcInstant(value)).toBe(expected);
  });
});

describe("parseUtcInstant accepted formats", () => {
  it.each([
    "2026-12-01 10:00",
    "12/01/2026 10:00",
    "December 1, 2026 10:00",
  ])("rejects the timezone-ambiguous format %j instead of reading it as browser-local time", (value) => {
    expect(parseUtcInstant(value)).toBeUndefined();
  });

  it.each([
    ["2026-12-01", "2026-12-01T00:00:00.000Z"],
    ["2026-12-01T10:00:00.123", "2026-12-01T10:00:00.123Z"],
    ["2026-12-01T10:00+07:00", "2026-12-01T03:00:00.000Z"],
    ["2026-12-01T10:00:00+0700", "2026-12-01T03:00:00.000Z"],
  ])("keeps the unambiguous instant %j", (value, expected) => {
    expect(parseUtcInstant(value)).toBe(expected);
  });
});
