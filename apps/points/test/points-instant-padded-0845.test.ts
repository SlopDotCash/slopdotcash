// spec/points/periods.md, "An instant is a UTC month and day, and a period is the month of occurrence"
import { describe, expect, it } from "vitest";
import { instantAt, instantOf } from "../src/kernels/records/instants.ts";

describe("instant parsing", () => {
  it("reads a padded instant as its day", () => {
    expect(instantOf(" 2026-12-21T08:45:00.000Z ")).toBe(instantAt(2026, 12, 21));
    expect(instantOf(" 2026-13-21T08:45:00.000Z ")).toBeNull();
    expect(instantOf("  ")).toBeNull();
  });
});
