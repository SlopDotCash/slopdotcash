import { describe, expect, it } from "vitest";
import { openingRecord, restrictive, type HistoryRow } from "../src/projects/enforcement/history.ts";

const row = (action: string, stateAfter: string): HistoryRow => ({
  action, stateAfter, appealAfter: "none", actorId: "1", actorRole: "moderator",
  sequence: 1, bannedAccounts: [], reinstatedAccounts: [],
});

describe("restriction action spelling reading", () => {
  it("reads a padded or capitalised action as that action", () => {
    expect(restrictive("ban")).toBe(true);
    expect(restrictive(" BAN ")).toBe(true);
    expect(restrictive("Quarantine")).toBe(true);
    expect(restrictive("release")).toBe(false);
    expect(openingRecord([row(" BAN ", "banned")])).toBe(0);
    expect(openingRecord([row("release", "clear")])).toBe(-1);
  });
});
