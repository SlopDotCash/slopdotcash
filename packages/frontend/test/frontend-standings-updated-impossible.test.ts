// spec/frontend/presentation.md, "Home shows the top ten public contributors only while the standings were collected within the last 36 hours"
import { describe, expect, it } from "vitest";
import { updatedText } from "../src/screens/home/HomeStandings.tsx";
describe("standings updated impossible", () => {
  it("an impossible standings age reads as recently, not a negative age", () => {
    expect(updatedText({ tag: "MinutesAgo", minutes: -1 } as never)).toBe("Updated recently");
    expect(updatedText({ tag: "HoursAgo", hours: Number.NaN } as never)).toBe("Updated recently");
    expect(updatedText({ tag: "MinutesAgo", minutes: 1.5 } as never)).toBe("Updated recently");
  });
  it("ordinary ages keep their reading", () => {
    expect(updatedText({ tag: "MinutesAgo", minutes: 5 } as never)).toBe("Updated 5 min ago");
    expect(updatedText({ tag: "HoursAgo", hours: 3 } as never)).toBe("Updated 3 h ago");
  });
});
