// spec/points/periods.md, "An instant is a UTC month and day, and a period is the month of occurrence"
import { describe, expect, it } from "vitest";
import { instantAt, instantOf } from "../src/kernels/records/instants.ts";

describe("instant recording spelling", () => {
  it("names a padded instant the same as an ordinary one", () => {
    expect(instantOf(" 2026-12-01t00:00:00.000z ")).toBe(instantAt(2026, 12, 1));
    expect(instantOf("2026-02-29T00:00:00.000Z")).toBeNull();
  });

  it("still names an ordinary instant as before", () => {
    expect(instantOf("2026-12-01T00:00:00.000Z")).toBe(instantAt(2026, 12, 1));
    expect(instantOf("2026-13-01T00:00:00.000Z")).toBeNull();
    expect(instantOf("not an instant")).toBeNull();
  });
});
