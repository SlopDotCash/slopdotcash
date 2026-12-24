import { describe, expect, it } from "vitest";
import { formatDateTime } from "../src/app/format.ts";

describe("a stored instant recorded with a lowercase t or z", () => {
  it("still formats exactly as the uppercase spelling", () => {
    expect(formatDateTime("2026-12-24t10:30:00z")).toBe(formatDateTime("2026-12-24T10:30:00Z"));
    expect(formatDateTime("2026-12-24t10:30:00z")).not.toBe("\u2014");
    expect(formatDateTime("2026-12-24T10:30:00+07:00")).toBe(formatDateTime("2026-12-24t03:30:00z"));
  });
  it("still formats an impossible or non-ISO instant as a dash", () => {
    expect(formatDateTime("2026-02-30t10:30:00z")).toBe("\u2014");
    expect(formatDateTime("24 Dec 2026")).toBe("\u2014");
    expect(formatDateTime("")).toBe("\u2014");
  });
});
