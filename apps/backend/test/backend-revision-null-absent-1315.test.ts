// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { describe, expect, it } from "vitest";
import { classified, same } from "../src/projects/owner/revisionChanges.ts";

describe("owner revision change classification", () => {
  it("counts a field removed while null, and a null field added, as changed", () => {
    expect(classified({ image: null }, {}).presentation).toEqual(["image"]);
    expect(classified({}, { image: null }).presentation).toEqual(["image"]);
  });

  it("counts no change when the field is absent on both sides or equal on both sides", () => {
    expect(classified({ name: "x" }, { name: "x" })).toEqual({ presentation: [], executable: [], financial: [], restricted: [] });
    expect(same({ b: 1, a: 2 }, { a: 2, b: 1 })).toBe(true);
  });

  it("does not read a non-finite number as null", () => {
    expect(same(Number.NaN, null)).toBe(false);
    expect(same(Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY)).toBe(true);
    expect(same(undefined, null)).toBe(false);
  });
});
