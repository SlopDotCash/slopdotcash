// spec/frontend/registry.md, "A page that acts on a project manifest needs a current registry and other pages show the last good registry labelled stale"
import { describe, expect, it } from "vitest";
import { formatDateTime } from "../src/app/format.ts";

describe("formatDateTime UTC hour", () => {
  it("shows the first hour of the UTC day as 00, not 24", () => {
    expect(formatDateTime("2026-12-10T00:28:00.000Z")).toBe("Dec 10, 2026, 00:28 UTC");
    expect(formatDateTime("2026-12-10T00:00:00.000Z")).toBe("Dec 10, 2026, 00:00 UTC");
  });

  it("keeps the other hours and the unreadable dash", () => {
    expect(formatDateTime("2026-12-10T04:28:00.000Z")).toBe("Dec 10, 2026, 04:28 UTC");
    expect(formatDateTime("2026-12-10T23:59:00.000Z")).toBe("Dec 10, 2026, 23:59 UTC");
    expect(formatDateTime("not-a-date")).toBe("—");
  });
});
