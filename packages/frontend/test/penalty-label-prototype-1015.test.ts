// spec/frontend/views.md, "Story: Read a contributor's profile"
import { describe, expect, it } from "vitest";
import { penaltyLabel } from "../src/screens/profiles/profile.ts";

describe("penalty category labels", () => {
  it("labels the known categories as before", () => {
    expect(penaltyLabel("spam")).toBe("Spam");
    expect(penaltyLabel("gaming")).toBe("Rule violation");
    expect(penaltyLabel("missing_evidence")).toBe("Missing PR evidence");
  });

  it("shows an unknown category as itself, not an inherited Object member", () => {
    expect(penaltyLabel("toString")).toBe("toString");
    expect(penaltyLabel("constructor")).toBe("constructor");
    expect(penaltyLabel("hasOwnProperty")).toBe("hasOwnProperty");
    expect(penaltyLabel("unknown-category")).toBe("unknown-category");
  });
});
