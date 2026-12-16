// spec/security/enforcement.md, "A moderator quarantines a clear project or bans it, and decides a service ban"
import { describe, expect, it } from "vitest";
import { enforcementActionOf } from "../src/screens/admin/EnforcementPanel.tsx";
describe("enforcement action empty", () => {
  it("no available enforcement action reads as no action, not quarantine", () => {
    expect(enforcementActionOf([], null)).toBeNull();
    expect(enforcementActionOf([], "quarantine" as never)).toBeNull();
  });
  it("available enforcement actions keep their reading", () => {
    expect(enforcementActionOf(["ban" as never], null)).toBe("ban");
    expect(enforcementActionOf(["ban" as never, "quarantine" as never], "quarantine" as never)).toBe("quarantine");
    expect(enforcementActionOf(["ban" as never], "quarantine" as never)).toBe("ban");
  });
});
