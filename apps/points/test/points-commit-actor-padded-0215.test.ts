// spec/points/authorship.md, "Only accepted unique commits contribute line weight, a merge only through its one merge resolution"
import { describe, expect, it } from "vitest";
import { commitActorKind, isAgentAccount, isCreditEligibleCommitAuthor } from "../src/kernels/scoring/lines.ts";

describe("commit actor recording spelling", () => {
  it("names a padded commit actor the same as an ordinary one", () => {
    expect(commitActorKind({ id: "actor-1", kind: " bot " })).toBe("Bot");
    expect(isCreditEligibleCommitAuthor({ id: "actor-1", kind: " bot " })).toBe(false);
    expect(isAgentAccount(" U_kgDOD-0LXg ")).toBe(true);
    expect(commitActorKind({ id: " U_kgDOD-0LXg ", kind: "User" })).toBe("VendorAgent");
    expect(isCreditEligibleCommitAuthor({ id: " U_kgDOD-0LXg ", kind: "User" })).toBe(false);
  });

  it("still names an ordinary commit actor as before", () => {
    expect(commitActorKind({ id: "actor-1", kind: "Bot" })).toBe("Bot");
    expect(commitActorKind({ id: "actor-1", kind: "User" })).toBe("User");
    expect(isCreditEligibleCommitAuthor({ id: "actor-1", kind: "User" })).toBe(true);
    expect(isAgentAccount("actor-1")).toBe(false);
    expect(isCreditEligibleCommitAuthor(null)).toBe(false);
  });
});
