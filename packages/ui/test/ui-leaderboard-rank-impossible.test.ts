import { describe, expect, it } from "vitest";
import { rankText } from "../src/components/Leaderboard.tsx";
describe("leaderboard rank", () => {
  it("an impossible leaderboard rank reads as a dash", () => {
    expect(rankText(0)).toBe("—");
    expect(rankText(-1)).toBe("—");
    expect(rankText(1.5)).toBe("—");
    expect(rankText(Number.NaN)).toBe("—");
  });
  it("ordinary ranks stand as given", () => {
    expect(rankText(1)).toBe("1");
    expect(rankText(12)).toBe("12");
  });
});
