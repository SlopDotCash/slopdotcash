// spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1"
import { describe, expect, it } from "vitest";
import { sourceOf } from "../src/platform/arrivalSource.ts";

describe("arrival source", () => {
  it("keeps a hyphenated source and refuses a dangling or doubled hyphen", () => {
    expect(sourceOf("partner")).toBe("partner");
    expect(sourceOf("partner-2026")).toBe("partner-2026");
    expect(sourceOf("a".repeat(32))).toBe("a".repeat(32));
    expect(sourceOf("partner-")).toBeNull();
    expect(sourceOf("partner--2026")).toBeNull();
    expect(sourceOf("-partner")).toBeNull();
    expect(sourceOf("a".repeat(33))).toBeNull();
  });
});
