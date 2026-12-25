// spec/security/enforcement.md, "Restriction state, appeals and findings stay consistent"
import { describe, expect, it } from "vitest";
import { foldRestriction, restrictive } from "../src/projects/enforcement/history.ts";

describe("enforcement action reading", () => {
  it("reads a padded or capitalised ban and quarantine as restrictive", () => {
    expect(restrictive(" Ban ")).toBe(true);
    expect(restrictive("QUARANTINE")).toBe(true);
    expect(restrictive(" reinstate ")).toBe(false);
    expect(restrictive("banana")).toBe(false);
    expect(
      foldRestriction([
        {
          action: " Ban ",
          stateAfter: "banned",
          appealAfter: "none",
          actorId: "mod-1",
          actorRole: "moderator",
          sequence: 1,
          bannedAccounts: [],
          reinstatedAccounts: [],
        },
      ]),
    ).toEqual({ state: "banned", appeal: "none", opening: 0, restrictors: [0], last: 0 });
  });
});
