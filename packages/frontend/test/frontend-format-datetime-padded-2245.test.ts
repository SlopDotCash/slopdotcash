// spec/frontend/registry.md, "A page that acts on a project manifest needs a current registry and other pages show the last good registry labelled stale"
import { describe, expect, it } from "vitest";
import { formatDateTime, formatNoticeAge } from "../src/app/format.ts";
describe("stored timestamp recorded padded", () => {
  it("still shows its date instead of a dash", () => {
    expect(formatDateTime(" 2026-12-10T04:28:00.000Z ")).toBe("Dec 10, 2026, 04:28 UTC");
    expect(formatDateTime("\t2026-12-10T04:28:00+00:00\n")).toBe("Dec 10, 2026, 04:28 UTC");
    const nowMs = Date.parse("2026-12-12T12:00:00.000Z");
    const age = { unit: "AgeDate", count: 0 } as const;
    expect(formatNoticeAge(age, " 2026-12-10T04:28:00.000Z ", nowMs)).toEqual(formatNoticeAge(age, "2026-12-10T04:28:00.000Z", nowMs));
    expect(formatNoticeAge(age, " 2026-12-10T04:28:00.000Z ", nowMs).short).not.toBe("—");
  });
  it("still dashes an impossible, zone-less or unreadable time and reads an ordinary one as before", () => {
    expect(formatDateTime("2026-12-10T04:28:00.000Z")).toBe("Dec 10, 2026, 04:28 UTC");
    expect(formatDateTime(" 2026-02-30T04:28:00.000Z ")).toBe("—");
    expect(formatDateTime(" 2026-12-10T04:28:00 ")).toBe("—");
    expect(formatDateTime(" not-a-date ")).toBe("—");
    expect(formatDateTime("   ")).toBe("—");
    expect(formatDateTime("")).toBe("—");
  });
});
