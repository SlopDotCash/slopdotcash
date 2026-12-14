// spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login"
import { describe, expect, it } from "vitest";
import { penaltyLabel } from "../src/screens/profiles/profile.ts";

describe("a profile penalty's label", () => {
  it("names each known penalty category", () => {
    expect(penaltyLabel("spam")).toBe("Spam");
    expect(penaltyLabel("scam")).toBe("Scam");
    expect(penaltyLabel("busywork")).toBe("Rule violation");
    expect(penaltyLabel("gaming")).toBe("Rule violation");
    expect(penaltyLabel("missing_evidence")).toBe("Missing PR evidence");
  });

  it("shows an unknown category as itself, including Object.prototype names", () => {
    for (const category of ["other", "toString", "constructor", "hasOwnProperty", "__proto__"]) {
      expect(penaltyLabel(category)).toBe(category);
    }
  });
});
