// spec/ui/status.md, "Read states show loading, emptiness, staleness and failure differently"
import { describe, expect, it } from "vitest";
import { announcerFor, politeness, politenessFor } from "../src/lib/live.ts";

describe("live announcement recording spelling", () => {
  it("names a padded announcement the same as an ordinary one", () => {
    expect(politenessFor(" polite ")).toBe(politeness.Polite);
    expect(announcerFor("ASSERTIVE")).toBe("alert");
    expect(politenessFor(" Silent ")).toBe("off");
  });

  it("still names an ordinary announcement as before", () => {
    expect(politenessFor("Assertive")).toBe("assertive");
    expect(announcerFor("Polite")).toBe("status");
    expect(politenessFor("mystery")).toBeUndefined();
    expect(announcerFor("")).toBeUndefined();
  });
});
