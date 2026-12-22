// spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1"
import { describe, expect, it, vi } from "vitest";
import { arrivalSource, noteArrivalSource, sourceOf } from "../src/platform/arrivalSource.ts";

describe("arrival source recording spelling", () => {
  it("counts a padded source the same as an ordinary one", () => {
    expect(sourceOf(" Launch-1 ")).toBe("launch-1");
    const store = new Map<string, string>();
    vi.stubGlobal("sessionStorage", { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value) });
    try {
      noteArrivalSource("?src=&src=%20Launch-1%20");
      expect(arrivalSource()).toBe("launch-1");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("still counts a source with other characters as no source", () => {
    expect(sourceOf(" launch_1 ")).toBeNull();
    expect(sourceOf("  ")).toBeNull();
    expect(sourceOf(null)).toBeNull();
  });
});
