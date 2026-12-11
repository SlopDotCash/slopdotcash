// spec/backend/sponsorProgrammes.md, "Story: Set up and fund a sponsor programme under recorded rules"
import { describe, expect, it } from "vitest";
import { capInsertedCharacters } from "../src/screens/public/sponsorText.ts";

describe("sponsor form character caps", () => {
  it("caps by characters, not UTF-16 units", () => {
    expect(capInsertedCharacters("", "🚀".repeat(61), 120)).toBe("🚀".repeat(61));
    expect(capInsertedCharacters("", "🚀".repeat(251), 500)).toBe("🚀".repeat(251));
    expect(capInsertedCharacters("", "🚀".repeat(501), 500)).toBe("🚀".repeat(500));
    expect(capInsertedCharacters("", "Acme Foundation", 120)).toBe("Acme Foundation");
  });

  it("preserves existing text when editing a full field", () => {
    const full = "a".repeat(119) + "Z";
    expect(capInsertedCharacters(full, "X" + full, 120)).toBe(full);
    expect(capInsertedCharacters(full, full + "X", 120)).toBe(full);
    const almostFull = "a".repeat(118) + "Z";
    expect(capInsertedCharacters(almostFull, "XY" + almostFull, 120)).toBe("X" + almostFull);
    expect(capInsertedCharacters("🚀".repeat(120), "🚀".repeat(121), 120)).toBe("🚀".repeat(120));
  });
});
