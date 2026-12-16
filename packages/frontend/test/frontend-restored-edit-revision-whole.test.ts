// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { describe, expect, it } from "vitest";
import { restoredEdit } from "../src/screens/setup/update/revision.ts";
const saved = (baseRevision: number) => JSON.stringify({ headline: "x", baseRevision });
describe("restored edit revision whole", () => {
  it("a fractional or below-untouched base revision restores as untouched", () => {
    expect(restoredEdit(saved(1.5)).baseRevision).toBe(-1);
    expect(restoredEdit(saved(-2)).baseRevision).toBe(-1);
  });
  it("a whole base revision still restores", () => {
    expect(restoredEdit(saved(3)).baseRevision).toBe(3);
    expect(restoredEdit(saved(-1)).baseRevision).toBe(-1);
  });
});
