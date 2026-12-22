// spec/points/census.md, "A maintainer claim counts only from a trusted association or a claim label, and a claim comment lapses after seven days"
import { describe, expect, it } from "vitest";
import { authorKind, isConfirmationLabel, isContributorReadyLabel, isTrustedClaimAssociation, sameActor } from "../src/kernels/scoring/selection.ts";

describe("claim association recording spelling", () => {
  it("names a padded claim association the same as an ordinary one", () => {
    expect(isTrustedClaimAssociation(" member ")).toBe(true);
    expect(isTrustedClaimAssociation(" Owner ")).toBe(true);
    expect(sameActor({ id: " 1 ", login: " Alpha ", kind: "User" }, { id: "2", login: "alpha", kind: "User" })).toBe(true);
    expect(isContributorReadyLabel(" Help Wanted ")).toBe(true);
    expect(isConfirmationLabel(" Confirmed ")).toBe(true);
    expect(authorKind({ author: { id: "1", login: "bot", kind: " Bot " }, slopbot: false } as never)).toBe("BotAuthor");
  });

  it("still names an ordinary claim association as before", () => {
    expect(isTrustedClaimAssociation("MEMBER")).toBe(true);
    expect(isTrustedClaimAssociation("NONE")).toBe(false);
    expect(isContributorReadyLabel("help wanted")).toBe(true);
    expect(authorKind({ author: { id: "1", login: "human", kind: "User" }, slopbot: false } as never)).toBe("HumanAuthor");
  });
});
