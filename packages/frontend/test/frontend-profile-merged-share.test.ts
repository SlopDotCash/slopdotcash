// spec/frontend/views.md, "Story: Read a contributor's profile"
import { describe, expect, it } from "vitest";
import { mergedPercent } from "../src/screens/profiles/ProfileActivity.tsx";
describe("profile merged share", () => {
  it("an impossible merged share reads as no share, not past the whole", () => {
    expect(mergedPercent({ merged: 3, open: 0, closed: -1 })).toBeNull();
    expect(mergedPercent({ merged: Number.NaN, open: 0, closed: 1 })).toBeNull();
    expect(mergedPercent({ merged: 1.5, open: 0, closed: 1 })).toBeNull();
  });
  it("ordinary counts keep their share", () => {
    expect(mergedPercent({ merged: 3, open: 2, closed: 1 })).toBe(75);
    expect(mergedPercent({ merged: 0, open: 2, closed: 0 })).toBeNull();
  });
});
