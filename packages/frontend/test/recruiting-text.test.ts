// spec/backend/recruitingOptIn.md, "Story: Manage recruiting opt-in on account settings"; spec/backend/recruitingOptIn.md, "Story: Request an employer introduction strictly via Slop Inbox"
import { describe, expect, it } from "vitest";
import { capCharacters } from "../src/screens/account/recruitingText.ts";

describe("recruiting form character caps", () => {
  it("caps by characters, not UTF-16 units", () => {
    expect(capCharacters("🚀".repeat(81), 160)).toBe("🚀".repeat(81));
    expect(capCharacters("🚀".repeat(51), 100)).toBe("🚀".repeat(51));
    expect(capCharacters("🚀".repeat(501), 1000)).toBe("🚀".repeat(501));
    expect(capCharacters("🚀".repeat(1001), 1000)).toBe("🚀".repeat(1000));
    expect(capCharacters("Acme", 100)).toBe("Acme");
  });
});
