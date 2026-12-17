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
    ["2026-12-01T00:00:30.500", "2026-12-01T00:00:30.500Z"],
    ["2026-12-01T05:00:00+05:00", "2026-12-01T00:00:00.000Z"],
  ])("keeps the valid UTC instant %j", (value, expected) => {
    expect(parseUtcInstant(value)).toBe(expected);
  });

  it.each([
    "2026-12-01",
    "12/01/2026",
    "02/30/2026",
    "Dec 1, 2026 04:28",
    "2026-12-01 04:28",
    "2026-12-01T24:00",
    "2026-12-01T04:60",
  ])("rejects %j instead of reading it in the reader's timezone or rolling it over", (value) => {
    expect(parseUtcInstant(value)).toBeUndefined();
  });
});
