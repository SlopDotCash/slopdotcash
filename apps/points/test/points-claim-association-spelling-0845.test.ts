// spec/points/census.md, "A maintainer claim counts only from a trusted association or a claim label, and a claim comment lapses after seven days"
import { describe, expect, it } from "vitest";
import { authorKind, hasCreditedAssignee, isTrustedClaimAssociation } from "../src/kernels/scoring/selection.ts";

describe("claim association and actor kind spelling", () => {
  it("a trusted association reads the same however it is cased or padded", () => {
    for (const association of ["MEMBER", "member", " Member ", "Owner", "collaborator"]) {
      expect(isTrustedClaimAssociation(association)).toBe(true);
    }
    for (const association of ["NONE", "contributor", ""]) {
      expect(isTrustedClaimAssociation(association)).toBe(false);
    }
  });

  it("a bot or unknown author kind reads the same however it is cased or padded", () => {
    expect(authorKind({ author: { id: "1", login: "ci", kind: " Bot " }, slopbot: false } as never)).toBe("BotAuthor");
    expect(authorKind({ author: { id: "1", login: "ci", kind: "bot" }, slopbot: true } as never)).toBe("SlopbotAuthor");
    expect(authorKind({ author: { id: "1", login: "x", kind: "unknown" }, slopbot: false } as never)).toBe("UnknownAuthor");
    expect(authorKind({ author: { id: "1", login: "alice", kind: "User" }, slopbot: false } as never)).toBe("HumanAuthor");
    expect(hasCreditedAssignee({
      kind: "IssueItem", author: null,
      assignees: [{ id: "1", login: "ci", kind: "bot" }],
    } as never)).toBe(false);
  });
});
