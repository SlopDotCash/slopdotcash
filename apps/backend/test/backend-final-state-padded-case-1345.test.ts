import { describe, expect, it } from "vitest";
import { finalAppeal, finalState, type HistoryRow } from "../src/projects/enforcement/history.ts";

const row = (stateAfter: string, appealAfter: string): HistoryRow => ({
  action: "ban", stateAfter, appealAfter, actorId: "1", actorRole: "moderator",
  sequence: 1, bannedAccounts: [], reinstatedAccounts: [],
});

describe("restriction state spelling reading", () => {
  it("reads a padded or capitalised state as that state", () => {
    expect(finalState([])).toBe("clear");
    expect(finalState([row(" Banned ", "none")])).toBe("banned");
    expect(finalState([row("CLEAR", "none")])).toBe("clear");
    expect(finalAppeal([])).toBe("none");
    expect(finalAppeal([row("banned", " Open ")])).toBe("open");
  });
});
