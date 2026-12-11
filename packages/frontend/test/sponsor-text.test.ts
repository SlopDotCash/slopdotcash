// spec/backend/sponsorProgrammes.md, "Story: Set up and fund a sponsor programme under recorded rules"
import { describe, expect, it } from "vitest";
import { capCharacters } from "../src/screens/public/sponsorText.ts";

describe("sponsor form character caps", () => {
  it("caps by characters, not UTF-16 units", () => {
    expect(capCharacters("🚀".repeat(61), 120)).toBe("🚀".repeat(61));
    expect(capCharacters("🚀".repeat(251), 500)).toBe("🚀".repeat(251));
    expect(capCharacters("🚀".repeat(501), 500)).toBe("🚀".repeat(500));
    expect(capCharacters("Acme Foundation", 120)).toBe("Acme Foundation");
  });
});
