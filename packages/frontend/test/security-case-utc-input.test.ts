// spec/security/cases.md, "A case is received once, from a Slop receipt, a verified GitHub receipt or a confirmed legacy claim"
import { describe, expect, it } from "vitest";
import { utcInput } from "../src/flows/security/cases.vibe";

describe("utcInput calendar day", () => {
  it.each([
    "2026-02-30T10:00",
    "2026-02-29T10:00",
    "2026-04-31T10:00",
    "2026-13-01T10:00",
    "2026-01-01T24:00",
    "2026-01-01T10:60",
    "not-a-date",
    "",
  ])("rejects %j instead of rolling it into another instant", (value) => {
    expect(utcInput(value)).toBeNull();
  });

  it.each([
    ["2024-02-29T10:00", "2024-02-29T10:00:00.000Z"],
    ["2026-12-01T00:00", "2026-12-01T00:00:00.000Z"],
    ["2026-12-15T23:59", "2026-12-15T23:59:00.000Z"],
  ])("keeps the valid UTC minute %j", (value, expected) => {
    expect(utcInput(value)).toBe(expected);
  });
});
