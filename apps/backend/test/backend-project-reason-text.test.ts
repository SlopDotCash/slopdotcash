// spec/security/enforcement.md, "A moderator quarantines a clear project or bans it, and decides a service ban"; spec/backend/projects.md, "Administrators hold, delist, change the steward or place a project"
import { describe, expect, it } from "vitest";
import { boundedTextOf } from "../src/projects/enforcement/text.ts";

describe("project reason text characters", () => {
  it("counts characters, not UTF-16 units, at the 1000 and 500 limits", () => {
    expect(boundedTextOf("🚀".repeat(501), 1000)).toEqual({ kind: "accepted", text: "🚀".repeat(501) });
    expect(boundedTextOf("🚀".repeat(1000), 1000).kind).toBe("accepted");
    expect(boundedTextOf("🚀".repeat(1001), 1000)).toEqual({ kind: "outOfRange" });
    expect(boundedTextOf("🚀".repeat(251), 500).kind).toBe("accepted");
    expect(boundedTextOf("🚀".repeat(501), 500)).toEqual({ kind: "outOfRange" });
  });

  it("keeps the invalid and empty refusals distinct and trims before counting", () => {
    expect(boundedTextOf(42, 1000)).toEqual({ kind: "invalid" });
    expect(boundedTextOf("   ", 1000)).toEqual({ kind: "outOfRange" });
    expect(boundedTextOf("  documented reason  ", 1000)).toEqual({ kind: "accepted", text: "documented reason" });
  });
});
